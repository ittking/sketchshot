use crate::{
    CAPTURE_TRIGGER_LOCK,
    capture::{CaptureMeta, CaptureState, ScreenFrame},
    settings::SettingsState,
};
use serde::{Deserialize, Serialize};
use std::{
    ffi::{CString, c_char, c_void},
    fs,
    os::unix::ffi::OsStrExt,
    path::{Path, PathBuf},
    sync::{Arc, Mutex, mpsc},
    time::{Duration, Instant},
};
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder, WindowEvent};
use tempfile::{NamedTempFile, TempDir};

const CONTROL: &str = "recording-control";
const PREVIEW: &str = "recording-preview";
const MIN_PIXELS: u32 = 64;
const FAILURE: &str = "recordingFailed";

unsafe extern "C" {
    fn ss_request_screen_capture_access();
    fn ss_recording_check(request_permission: bool) -> i32;
    fn ss_recording_start(
        path: *const c_char,
        display_id: u32,
        x: f64,
        y: f64,
        w: f64,
        h: f64,
        pixel_width: u32,
        pixel_height: u32,
        handle: *mut *mut c_void,
    ) -> i32;
    fn ss_recording_failed(handle: *mut c_void) -> bool;
    fn ss_recording_finish(handle: *mut c_void, save: bool, duration: *mut f64) -> bool;
    fn ss_recording_border(sx: f64, sy: f64, sw: f64, sh: f64, x: f64, y: f64, w: f64, h: f64);
}

pub fn request_screen_capture_access() {
    unsafe { ss_request_screen_capture_access() };
}

#[derive(Clone, Copy, Deserialize)]
pub struct Rect {
    x: f64,
    y: f64,
    width: f64,
    height: f64,
}

#[derive(Clone, Copy)]
struct Region {
    source: Rect,
    width: u32,
    height: u32,
}

impl Region {
    fn new(rect: Rect, capture: &CaptureMeta) -> Result<Self, &'static str> {
        if ![rect.x, rect.y, rect.width, rect.height]
            .into_iter()
            .all(f64::is_finite)
            || rect.width <= 0.0
            || rect.height <= 0.0
            || capture.logical_width <= 0.0
            || capture.logical_height <= 0.0
        {
            return Err("recordingTooSmall");
        }
        let edges = |start: f64, length: f64, logical: f64, pixels: u32| {
            let scale = f64::from(pixels) / logical;
            let to_pixel =
                |point: f64| (point * scale).round().clamp(0.0, f64::from(pixels)) as u32;
            let start_px = to_pixel(start);
            let end_px = to_pixel(start + length);
            (f64::from(start_px) / scale, (end_px - start_px) & !1, scale)
        };
        let (x, width, sx) = edges(rect.x, rect.width, capture.logical_width, capture.width);
        let (y, height, sy) = edges(rect.y, rect.height, capture.logical_height, capture.height);
        if width < MIN_PIXELS || height < MIN_PIXELS {
            return Err("recordingTooSmall");
        }
        Ok(Self {
            source: Rect {
                x,
                y,
                width: f64::from(width) / sx,
                height: f64::from(height) / sy,
            },
            width,
            height,
        })
    }
}

struct NativeRecorder(*mut c_void);

impl NativeRecorder {
    fn start(display: u32, region: Region, path: &Path) -> Result<Self, &'static str> {
        let path = CString::new(path.as_os_str().as_bytes()).map_err(|_| FAILURE)?;
        let mut handle = std::ptr::null_mut();
        let rect = region.source;
        // The Objective-C module owns the stream and writer. This worker owns the opaque handle.
        check(unsafe {
            ss_recording_start(
                path.as_ptr(),
                display,
                rect.x,
                rect.y,
                rect.width,
                rect.height,
                region.width,
                region.height,
                &mut handle,
            )
        })?;
        Ok(Self(handle))
    }

    fn failed(&self) -> bool {
        unsafe { ss_recording_failed(self.0) }
    }

    fn finish(mut self) -> Result<f64, &'static str> {
        let mut duration = 0.0;
        let handle = std::mem::replace(&mut self.0, std::ptr::null_mut());
        if unsafe { ss_recording_finish(handle, true, &mut duration) }
            && duration.is_finite()
            && duration > 0.0
        {
            Ok(duration)
        } else {
            Err(FAILURE)
        }
    }
}

impl Drop for NativeRecorder {
    fn drop(&mut self) {
        if !self.0.is_null() {
            unsafe { ss_recording_finish(self.0, false, &mut 0.0) };
        }
    }
}

fn check(code: i32) -> Result<(), &'static str> {
    match code {
        0 => Ok(()),
        1 => Err("recordingPermission"),
        2 => Err("recordingUnsupported"),
        3 => Err("recordingDisplayChanged"),
        _ => Err(FAILURE),
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "lowercase")]
enum Action {
    Stop,
    Cancel,
}

struct Active {
    sender: mpsc::Sender<Action>,
    started_at: Option<Instant>,
    action: Option<Action>,
    blocked_at: Option<Instant>,
    directory: Arc<TempDir>,
}

impl Active {
    fn request(&mut self, action: Action) -> bool {
        if self.action.is_some() || (action == Action::Stop && self.started_at.is_none()) {
            return false;
        }
        self.action = Some(action);
        let _ = self.sender.send(action);
        true
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Video {
    duration: f64,
    width: u32,
    height: u32,
    bytes: u64,
    path: PathBuf,
}

struct Preview {
    video: Video,
    directory: Arc<TempDir>,
    saving: bool,
    saved: bool,
}

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Active(Active),
    Preview(Preview),
}

#[derive(Default)]
pub struct RecordingState(Mutex<Phase>);

pub fn stop_available(app: &AppHandle) -> bool {
    matches!(&*app.state::<RecordingState>().0.lock().unwrap(),
        Phase::Active(active) if active.started_at.is_some() && active.action.is_none())
}

pub fn block_capture(app: &AppHandle) -> bool {
    if let Phase::Active(active) = &mut *app.state::<RecordingState>().0.lock().unwrap() {
        active.blocked_at = Some(Instant::now());
        true
    } else {
        false
    }
}

fn update_tray(app: &AppHandle) {
    let settings = app.state::<SettingsState>().0.lock().unwrap().clone();
    crate::tray::refresh_tray_menu(app, &settings);
}

fn control_closed(app: &AppHandle) {
    if let Some(window) = app.get_webview_window(CONTROL) {
        let _ = window.destroy();
    }
    let _ = app.run_on_main_thread(|| unsafe {
        ss_recording_border(0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0, 0.0)
    });
}

fn control_position(screen: ScreenFrame, rect: Rect) -> (f64, f64) {
    const WIDTH: f64 = 346.0;
    const HEIGHT: f64 = 54.0;
    const GAP: f64 = 8.0;
    const TOP: f64 = 38.0;
    const BOTTOM: f64 = 8.0;
    let above = rect.y - HEIGHT - GAP;
    let below = rect.y + rect.height + GAP;
    let left = rect.x - WIDTH - GAP;
    let right = rect.x + rect.width + GAP;
    let center_x =
        (rect.x + (rect.width - WIDTH) / 2.0).clamp(GAP, (screen.width - WIDTH - GAP).max(GAP));
    let y_limit = (screen.height - HEIGHT - BOTTOM).max(TOP);
    let center_y = (rect.y + (rect.height - HEIGHT) / 2.0).clamp(TOP, y_limit);
    // A full-screen selection can occupy all usable space. In that case the
    // capture filter still guarantees that the controls are absent from the video.
    let (x, y) = if above >= TOP {
        (center_x, above)
    } else if below <= y_limit {
        (center_x, below)
    } else if right + WIDTH <= screen.width - GAP {
        (right, center_y)
    } else if left >= GAP {
        (left, center_y)
    } else {
        (center_x, y_limit)
    };
    (
        screen.origin_x + x,
        screen.origin_y + screen.height - y - HEIGHT,
    )
}

fn open_controls(app: &AppHandle, screen: ScreenFrame, rect: Rect) -> Result<(), &'static str> {
    let window = WebviewWindowBuilder::new(
        app,
        CONTROL,
        WebviewUrl::App("index.html?recording=control".into()),
    )
    .title("SketchShot")
    .inner_size(346.0, 54.0)
    .decorations(false)
    .always_on_top(true)
    .resizable(false)
    .skip_taskbar(true)
    .visible(false)
    .focused(false)
    .build()
    .map_err(|_| FAILURE)?;
    let event_app = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            request(&event_app, Action::Cancel);
        }
    });
    let (x, y) = control_position(screen, rect);
    app.run_on_main_thread(move || {
        crate::apply_macos_window_frame(
            &window,
            ScreenFrame {
                origin_x: x,
                origin_y: y,
                width: 346.0,
                height: 54.0,
            },
        );
        if let Ok(ptr) = window.ns_window() {
            use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};
            let native = unsafe { &*(ptr as *const NSWindow) };
            native.setHidesOnDeactivate(false);
            native.setCollectionBehavior(
                NSWindowCollectionBehavior::MoveToActiveSpace
                    | NSWindowCollectionBehavior::FullScreenAuxiliary,
            );
            native.orderFrontRegardless();
        }
        unsafe {
            ss_recording_border(
                screen.origin_x,
                screen.origin_y,
                screen.width,
                screen.height,
                screen.origin_x + rect.x,
                screen.origin_y + screen.height - rect.y - rect.height,
                rect.width,
                rect.height,
            );
        }
    })
    .map_err(|_| FAILURE)
}

fn language(app: &AppHandle, en: &'static str, zh: &'static str) -> &'static str {
    if app.state::<SettingsState>().0.lock().unwrap().language == "zh-CN" {
        zh
    } else {
        en
    }
}

fn activate_app() {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
    #[allow(deprecated)]
    NSRunningApplication::currentApplication()
        .activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
}

fn show_failure(app: &AppHandle, reason: &str) {
    let message = match reason {
        "recordingPermission" => language(
            app,
            "Allow SketchShot in System Settings → Privacy & Security → Screen & System Audio Recording, then reopen the app.",
            "请在「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」中允许 SketchShot，然后重新打开应用。",
        ),
        "recordingDisplayChanged" => language(
            app,
            "The selected display is unavailable. Select a region again.",
            "选区所在的显示器不可用，请重新框选。",
        ),
        _ => language(
            app,
            "The recording could not be completed. Check available disk space and try again.",
            "录屏未能完成。请检查磁盘可用空间后重试。",
        ),
    };
    let app = app.clone();
    let _ = app.run_on_main_thread(move || {
        activate_app();
        let _ = rfd::MessageDialog::new()
            .set_title("SketchShot")
            .set_description(message)
            .set_level(rfd::MessageLevel::Warning)
            .show();
    });
}

#[tauri::command]
pub async fn start_recording(
    app: AppHandle,
    window: WebviewWindow,
    screen_index: usize,
    seq: u64,
    rect: Rect,
) -> Result<(), &'static str> {
    if window.label() != crate::overlay_label(screen_index) {
        return Err(FAILURE);
    }
    let _trigger = CAPTURE_TRIGGER_LOCK
        .try_lock()
        .map_err(|_| "recordingSelectionEnded")?;
    let (region, display, screen) = {
        let state = app.state::<CaptureState>();
        let capture = state.0.lock().unwrap();
        if !capture.is_capturing
            || capture.mode != "capture"
            || seq != capture.seq
            || screen_index != capture.active_screen
        {
            return Err("recordingSelectionEnded");
        }
        let selected = capture
            .captures
            .get(screen_index)
            .ok_or("recordingSelectionEnded")?;
        (
            Region::new(rect, &selected.meta)?,
            selected.display_id.ok_or("recordingDisplayChanged")?,
            selected.screen_frame.ok_or("recordingDisplayChanged")?,
        )
    };
    check(unsafe { ss_recording_check(true) })?;
    let (sender, receiver) = mpsc::channel();
    let directory = Arc::new(
        tempfile::Builder::new()
            .prefix("sketchshot-recording-")
            .tempdir()
            .map_err(|_| FAILURE)?,
    );
    {
        let state = app.state::<RecordingState>();
        let mut phase = state.0.lock().unwrap();
        if !matches!(*phase, Phase::Idle) {
            return Err(if matches!(*phase, Phase::Preview(_)) {
                "recordingPreviewOpen"
            } else {
                "recordingBusy"
            });
        }
        *phase = Phase::Active(Active {
            sender,
            directory: directory.clone(),
            started_at: None,
            action: None,
            blocked_at: None,
        });
    }
    crate::hide_all_overlays(&app);
    std::thread::spawn(move || {
        let result = record(&app, screen, region, display, directory, receiver);
        control_closed(&app);
        let state = app.state::<RecordingState>();
        match result {
            Ok(Some(preview)) => {
                *state.0.lock().unwrap() = Phase::Preview(preview);
                if open_preview(&app).is_err() {
                    discard_preview(&app);
                    show_failure(&app, FAILURE);
                }
            }
            result => {
                *state.0.lock().unwrap() = Phase::Idle;
                if let Err(reason) = result {
                    show_failure(&app, reason);
                }
            }
        }
        update_tray(&app);
    });
    Ok(())
}

fn record(
    app: &AppHandle,
    screen: ScreenFrame,
    region: Region,
    display: u32,
    directory: Arc<TempDir>,
    receiver: mpsc::Receiver<Action>,
) -> Result<Option<Preview>, &'static str> {
    let path = directory.path().join("recording.mp4");
    open_controls(app, screen, region.source)?;
    if receiver.try_recv() == Ok(Action::Cancel) {
        return Ok(None);
    }

    let started = NativeRecorder::start(display, region, &path);
    if receiver.try_recv() == Ok(Action::Cancel) {
        return Ok(None);
    }
    let recorder = started?;
    if let Phase::Active(active) = &mut *app.state::<RecordingState>().0.lock().unwrap() {
        active.started_at = Some(Instant::now());
    }
    update_tray(app);
    let duration = loop {
        match receiver.recv_timeout(Duration::from_millis(250)) {
            Ok(Action::Cancel) | Err(mpsc::RecvTimeoutError::Disconnected) => return Ok(None),
            Ok(Action::Stop) => break recorder.finish()?,
            Err(mpsc::RecvTimeoutError::Timeout) if recorder.failed() => return Err(FAILURE),
            Err(mpsc::RecvTimeoutError::Timeout) => (),
        }
    };
    let bytes = fs::metadata(&path).map_err(|_| FAILURE)?.len();
    if bytes == 0 {
        return Err(FAILURE);
    }
    app.asset_protocol_scope()
        .allow_file(&path)
        .map_err(|_| FAILURE)?;
    Ok(Some(Preview {
        video: Video {
            duration,
            bytes,
            path,
            width: region.width,
            height: region.height,
        },
        directory,
        saving: false,
        saved: false,
    }))
}

fn request(app: &AppHandle, action: Action) {
    let changed = match &mut *app.state::<RecordingState>().0.lock().unwrap() {
        Phase::Active(active) => active.request(action),
        _ => false,
    };
    if changed {
        update_tray(app);
    }
}

pub fn stop_from_tray(app: &AppHandle) {
    request(app, Action::Stop);
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RecordingStatus {
    elapsed: Option<u64>,
    action: Option<Action>,
    blocked: bool,
}

#[tauri::command]
pub fn recording_status(app: AppHandle, window: WebviewWindow) -> Option<RecordingStatus> {
    if window.label() != CONTROL {
        return None;
    }
    if let Phase::Active(active) = &*app.state::<RecordingState>().0.lock().unwrap() {
        Some(RecordingStatus {
            elapsed: active.started_at.map(|start| start.elapsed().as_secs()),
            action: active.action,
            blocked: active
                .blocked_at
                .is_some_and(|time| time.elapsed() < Duration::from_secs(3)),
        })
    } else {
        None
    }
}

#[tauri::command]
pub fn end_recording(app: AppHandle, window: WebviewWindow, save: bool) {
    if window.label() == CONTROL {
        request(&app, if save { Action::Stop } else { Action::Cancel });
    }
}

fn open_preview(app: &AppHandle) -> Result<(), &'static str> {
    let window = WebviewWindowBuilder::new(
        app,
        PREVIEW,
        WebviewUrl::App("index.html?recording=preview".into()),
    )
    .title(language(app, "Recording preview", "录屏预览"))
    .inner_size(650.0, 480.0)
    .min_inner_size(400.0, 320.0)
    .center()
    .build()
    .map_err(|_| FAILURE)?;
    let event_app = app.clone();
    window.on_window_event(move |event| {
        if let WindowEvent::CloseRequested { api, .. } = event {
            api.prevent_close();
            close_preview(&event_app);
        }
    });
    app.run_on_main_thread(|| {
        activate_app();
    })
    .map_err(|_| FAILURE)?;
    Ok(())
}

#[tauri::command]
pub fn recording_video(app: AppHandle, window: WebviewWindow) -> Option<Video> {
    if window.label() == PREVIEW {
        if let Phase::Preview(preview) = &*app.state::<RecordingState>().0.lock().unwrap() {
            return Some(preview.video.clone());
        }
    }
    None
}

fn discard_preview(app: &AppHandle) {
    let state = app.state::<RecordingState>();
    let mut phase = state.0.lock().unwrap();
    if let Phase::Preview(preview) = &*phase {
        let _ = app.asset_protocol_scope().forbid_file(&preview.video.path);
        *phase = Phase::Idle;
    }
}

fn close_preview(app: &AppHandle) {
    let state = app.state::<RecordingState>();
    let should_confirm = match &mut *state.0.lock().unwrap() {
        Phase::Preview(preview) if !preview.saving => {
            preview.saving = true;
            !preview.saved
        }
        _ => return,
    };
    // A native close event can be delivered on AppKit's main thread. Queue the
    // confirmation so the original close event returns before opening a dialog.
    let handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        let confirmed = !should_confirm
            || rfd::MessageDialog::new()
                .set_title(language(&handle, "Discard recording?", "丢弃录屏？"))
                .set_description(language(
                    &handle,
                    "This recording has not been saved.",
                    "这段录屏尚未保存。",
                ))
                .set_buttons(rfd::MessageButtons::OkCancelCustom(
                    language(&handle, "Discard", "丢弃").into(),
                    language(&handle, "Back to preview", "返回预览").into(),
                ))
                .show()
                == rfd::MessageDialogResult::Custom(language(&handle, "Discard", "丢弃").into());
        if confirmed {
            discard_preview(&handle);
            if let Some(window) = handle.get_webview_window(PREVIEW) {
                let _ = window.destroy();
            }
        } else if let Phase::Preview(preview) =
            &mut *handle.state::<RecordingState>().0.lock().unwrap()
        {
            preview.saving = false;
        }
    });
}

#[tauri::command]
pub fn close_recording_preview(app: AppHandle, window: WebviewWindow) {
    if window.label() == PREVIEW {
        close_preview(&app);
    }
}

#[tauri::command]
pub async fn save_recording(app: AppHandle, window: WebviewWindow) -> Result<bool, &'static str> {
    if window.label() != PREVIEW {
        return Err(FAILURE);
    }
    let state = app.state::<RecordingState>();
    let (source, directory) = match &mut *state.0.lock().unwrap() {
        Phase::Preview(preview) if !preview.saving => {
            preview.saving = true;
            (preview.video.path.clone(), preview.directory.clone())
        }
        _ => return Ok(false),
    };
    let result = async {
        let filename = chrono::Local::now()
            .format("SketchShot_%Y%m%d_%H%M%S.mp4")
            .to_string();
        let mut dialog = rfd::AsyncFileDialog::new()
            .set_file_name(&filename)
            .add_filter("MP4", &["mp4"]);
        if let Ok(desktop) = app.path().desktop_dir() {
            dialog = dialog.set_directory(desktop);
        }
        let Some(destination) = dialog.save_file().await else {
            return Ok(false);
        };
        let mut path = destination.path().to_owned();
        if path.extension().is_none() {
            path.set_extension("mp4");
        }
        tauri::async_runtime::spawn_blocking(move || {
            let _directory = directory;
            export(&source, &path)
        })
        .await
        .map_err(|_| "recordingSaveFailed")?
        .map_err(|_| "recordingSaveFailed")?;
        Ok(true)
    }
    .await;
    if let Phase::Preview(preview) = &mut *state.0.lock().unwrap() {
        preview.saving = false;
        preview.saved |= matches!(result, Ok(true));
    }
    result
}

fn export(source: &Path, destination: &Path) -> std::io::Result<()> {
    let parent = destination
        .parent()
        .ok_or(std::io::ErrorKind::InvalidInput)?;
    let mut temp = NamedTempFile::new_in(parent)?;
    std::io::copy(&mut fs::File::open(source)?, temp.as_file_mut())?;
    temp.as_file().sync_all()?;
    temp.persist(destination)?;
    Ok(())
}

pub fn shutdown(app: &AppHandle) {
    let state = app.state::<RecordingState>();
    let mut phase = state.0.lock().unwrap();
    match &mut *phase {
        Phase::Active(active) => {
            active.request(Action::Cancel);
            // The native writer may still hold the file descriptor while quitting.
            // Unlink the private cache directory before the process terminates.
            let _ = fs::remove_dir_all(active.directory.path());
        }
        Phase::Preview(preview) => {
            let _ = fs::remove_dir_all(preview.directory.path());
        }
        Phase::Idle => {}
    }
    *phase = Phase::Idle;
}

#[cfg(test)]
mod tests {
    use super::*;

    fn capture() -> CaptureMeta {
        CaptureMeta {
            seq: 1,
            mode: "capture".into(),
            screen_index: 0,
            is_active: true,
            width: 200,
            height: 200,
            logical_width: 100.0,
            logical_height: 100.0,
            monitor_x: 0,
            monitor_y: 0,
            scale_factor: 2.0,
        }
    }

    #[test]
    fn selection_fits_display_and_rounds_inward_to_even_pixels() {
        let region = Region::new(
            Rect {
                x: 3.5,
                y: 4.5,
                width: 32.5,
                height: 76.5,
            },
            &capture(),
        )
        .unwrap();
        assert_eq!((region.width, region.height), (64, 152));
        assert_eq!((region.source.x, region.source.y), (3.5, 4.5));
        assert_eq!((region.source.width, region.source.height), (32.0, 76.0));

        let clipped = Region::new(
            Rect {
                x: 67.5,
                y: -2.0,
                width: 60.0,
                height: 39.0,
            },
            &capture(),
        )
        .unwrap();
        assert_eq!((clipped.width, clipped.height), (64, 74));
        assert_eq!(clipped.source.y, 0.0);
        assert!(
            Region::new(
                Rect {
                    x: 69.0,
                    y: 0.0,
                    width: 50.0,
                    height: 50.0
                },
                &capture()
            )
            .is_err()
        );
        assert!(
            Region::new(
                Rect {
                    x: f64::NAN,
                    y: 5.0,
                    width: 50.0,
                    height: 50.0
                },
                &capture()
            )
            .is_err()
        );
    }

    #[test]
    fn recording_actions_are_single_use_and_cache_is_removed_with_its_owner() {
        let directory = Arc::new(tempfile::tempdir().unwrap());
        let path = directory.path().join("recording.mp4");
        fs::write(&path, b"temporary recording").unwrap();
        let (sender, receiver) = mpsc::channel();
        let mut active = Active {
            sender,
            started_at: None,
            action: None,
            blocked_at: None,
            directory,
        };
        assert!(!active.request(Action::Stop));
        active.started_at = Some(Instant::now());
        assert!(active.request(Action::Stop));
        assert!(!active.request(Action::Cancel));
        assert_eq!(receiver.try_recv(), Ok(Action::Stop));
        drop(active);
        assert!(!path.exists());

        let (sender, receiver) = mpsc::channel();
        let mut starting = Active {
            sender,
            started_at: None,
            action: None,
            blocked_at: None,
            directory: Arc::new(tempfile::tempdir().unwrap()),
        };
        assert!(starting.request(Action::Cancel));
        assert_eq!(receiver.try_recv(), Ok(Action::Cancel));
    }

    #[test]
    fn export_replaces_destination_only_after_a_successful_copy() {
        let directory = tempfile::tempdir().unwrap();
        let source = directory.path().join("source.mp4");
        let destination = directory.path().join("destination.mp4");
        fs::write(&destination, b"existing").unwrap();
        assert!(export(&source, &destination).is_err());
        assert_eq!(fs::read(&destination).unwrap(), b"existing");
        fs::write(&source, b"new recording").unwrap();
        export(&source, &destination).unwrap();
        assert_eq!(fs::read(&destination).unwrap(), b"new recording");
    }

    #[test]
    fn control_switches_sides_near_the_top_of_the_display() {
        let screen = ScreenFrame {
            origin_x: -500.0,
            origin_y: 100.0,
            width: 500.0,
            height: 400.0,
        };
        let region = Rect {
            x: 90.0,
            y: 5.0,
            width: 100.0,
            height: 80.0,
        };
        let (_, below) = control_position(screen, region);
        let (_, above) = control_position(screen, Rect { y: 160.0, ..region });
        assert_eq!(below, 353.0);
        assert_eq!(above, 348.0);
    }
}
