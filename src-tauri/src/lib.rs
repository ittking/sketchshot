mod capture;
mod clipboard;
mod ocr;
mod settings;
mod translate;

use capture::{
    capture_all_screens, crop_rgba_region, CaptureMeta, CaptureState, ScreenFrame, ScreenTarget,
};
use clipboard::{
    save_png_bytes_to_dir, save_rgba_to_dir, write_png_bytes_to_clipboard,
    write_rgba_to_clipboard, write_text_to_clipboard,
};
use ocr::recognize_text_blocks;
use serde::Serialize;
use settings::{
    format_shortcut_badge, load_settings_from_disk, save_settings_to_disk, AppSettings,
    SettingsState, DEFAULT_LASER_SHORTCUT, DEFAULT_SHORTCUT,
};
use std::collections::HashMap;
use std::str::FromStr;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{
    http::{header, Response, StatusCode},
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Emitter, Manager, WebviewUrl, WebviewWindowBuilder,
};
#[cfg(not(target_os = "macos"))]
use tauri::{PhysicalPosition, PhysicalSize};
use tauri_plugin_autostart::ManagerExt as AutostartExt;
use tauri_plugin_global_shortcut::{GlobalShortcutExt, Shortcut, ShortcutState};
use tauri_plugin_updater::UpdaterExt;
use translate::{test_translation_settings, translate_ocr_blocks, TranslatedBlock};

const TRAY_ID: &str = "sketchshot-tray";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub available: bool,
    pub current_version: String,
    pub version: Option<String>,
    pub notes: Option<String>,
    pub pub_date: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateProgress {
    pub downloaded: u64,
    pub total: Option<u64>,
}

#[derive(Default)]
struct UpdateState {
    pending: Mutex<Option<UpdateInfo>>,
    is_downloading: AtomicBool,
}

struct DownloadGuard<'a>(&'a AtomicBool);
impl Drop for DownloadGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

struct PinStore {
    next_id: u64,
    images: HashMap<u64, Vec<u8>>,
}

struct PinState(Mutex<PinStore>);

impl Default for PinState {
    fn default() -> Self {
        Self(Mutex::new(PinStore {
            next_id: 1,
            images: HashMap::new(),
        }))
    }
}

fn overlay_label(screen_index: usize) -> String {
    format!("overlay-{screen_index}")
}

#[cfg(target_os = "macos")]
fn configure_macos_overlay_window(window: &tauri::WebviewWindow) {
    use objc2_app_kit::{NSWindow, NSWindowAnimationBehavior, NSWindowCollectionBehavior};

    if let Ok(ns_win_ptr) = window.ns_window() {
        unsafe {
            let ns_window = &*(ns_win_ptr as *const NSWindow);
            ns_window.setHidesOnDeactivate(false);
            ns_window.setAnimationBehavior(NSWindowAnimationBehavior::None);
            // NSScreenSaverWindowLevel (1000) sits above the menu bar, Dock, and fullscreen apps
            ns_window.setLevel(1000);
            let behavior = NSWindowCollectionBehavior::MoveToActiveSpace
                | NSWindowCollectionBehavior::FullScreenAuxiliary
                | NSWindowCollectionBehavior::Stationary
                | NSWindowCollectionBehavior::IgnoresCycle;
            ns_window.setCollectionBehavior(behavior);
        }
    }
}

#[cfg(target_os = "macos")]
fn apply_macos_window_frame(window: &tauri::WebviewWindow, frame: ScreenFrame) {
    use objc2_app_kit::NSWindow;
    use objc2_foundation::{NSPoint, NSRect, NSSize};

    if let Ok(ns_win_ptr) = window.ns_window() {
        unsafe {
            let ns_window = &*(ns_win_ptr as *const NSWindow);
            let rect = NSRect::new(
                NSPoint::new(frame.origin_x, frame.origin_y),
                NSSize::new(frame.width, frame.height),
            );
            ns_window.setFrame_display(rect, false);
        }
    }
}

#[cfg(target_os = "macos")]
fn resolve_macos_screens(app: &AppHandle) -> (Vec<ScreenTarget>, usize) {
    use objc2::MainThreadMarker;
    use objc2_app_kit::{NSEvent, NSScreen};
    use std::sync::mpsc;

    let (tx, rx) = mpsc::channel();
    let _ = app.run_on_main_thread(move || {
        let result = MainThreadMarker::new().map(|mtm| {
            let mouse = NSEvent::mouseLocation();
            let screens = NSScreen::screens(mtm);
            let count = screens.count();
            if count == 0 {
                return (Vec::new(), 0);
            }
            let primary_h = screens.objectAtIndex(0).frame().size.height;
            let mut active_idx = 0usize;
            let mut list = Vec::with_capacity(count);

            for i in 0..count {
                let s = screens.objectAtIndex(i);
                let f = s.frame();
                if mouse.x >= f.origin.x
                    && mouse.x < f.origin.x + f.size.width
                    && mouse.y >= f.origin.y
                    && mouse.y < f.origin.y + f.size.height
                {
                    active_idx = i;
                }

                let cg_center_x = (f.origin.x + f.size.width / 2.0).round() as i32;
                let cg_center_y =
                    (primary_h - (f.origin.y + f.size.height / 2.0)).round() as i32;

                list.push(ScreenTarget {
                    screen_index: i,
                    cg_center_x,
                    cg_center_y,
                    frame: ScreenFrame {
                        origin_x: f.origin.x,
                        origin_y: f.origin.y,
                        width: f.size.width,
                        height: f.size.height,
                    },
                });
            }

            (list, active_idx)
        });
        let _ = tx.send(result.unwrap_or_default());
    });

    rx.recv().unwrap_or_default()
}

fn ensure_overlay_window(
    app: &AppHandle,
    screen_index: usize,
    initial_frame: Option<ScreenFrame>,
) -> Result<tauri::WebviewWindow, String> {
    let label = overlay_label(screen_index);
    if let Some(existing) = app.get_webview_window(&label) {
        return Ok(existing);
    }

    let url = format!("index.html?screen={screen_index}");
    let (init_w, init_h) = initial_frame
        .map(|f| (f.width, f.height))
        .unwrap_or((1280.0, 800.0));

    let window = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
        .title(format!("SketchShot #{screen_index}"))
        .inner_size(init_w, init_h)
        .visible(false)
        .decorations(false)
        .resizable(false)
        .shadow(false)
        .skip_taskbar(true)
        .build()
        .map_err(|e| format!("Failed to create overlay window {label}: {e}"))?;

    #[cfg(target_os = "windows")]
    if let Ok(raw) = window.hwnd() {
        use windows::Win32::Foundation::HWND;
        use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_TRANSITIONS_FORCEDISABLED};

        // The frozen frame must replace the desktop without a native show/hide animation.
        let disabled = 1i32;
        unsafe {
            let _ = DwmSetWindowAttribute(
                HWND(raw.0.cast()),
                DWMWA_TRANSITIONS_FORCEDISABLED,
                (&disabled as *const i32).cast(),
                std::mem::size_of_val(&disabled) as u32,
            );
        }
    }

    #[cfg(target_os = "macos")]
    {
        let win_clone = window.clone();
        let _ = app.run_on_main_thread(move || {
            configure_macos_overlay_window(&win_clone);
            if let Some(f) = initial_frame {
                apply_macos_window_frame(&win_clone, f);
            }
        });
    }

    Ok(window)
}

#[cfg(target_os = "macos")]
fn prepare_macos_hidden_render_window(window: &tauri::WebviewWindow, frame: Option<ScreenFrame>) {
    use objc2_app_kit::NSWindow;

    configure_macos_overlay_window(window);
    if let Some(f) = frame {
        apply_macos_window_frame(window, f);
    }
    if let Ok(ns_win_ptr) = window.ns_window() {
        unsafe {
            let ns_window = &*(ns_win_ptr as *const NSWindow);
            // Set alpha to 0 and order front so WKWebView wakes up its GPU compositor
            // and renders the brand-new screenshot completely invisibly before reveal.
            ns_window.setAlphaValue(0.0);
            ns_window.orderFrontRegardless();
        }
    }
}

#[cfg(target_os = "macos")]
fn present_all_macos_overlays_atomically(
    app: &AppHandle,
    screen_indices: Vec<usize>,
    active_screen: usize,
) {
    use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWindow};

    let app_handle = app.clone();
    let _ = app.run_on_main_thread(move || {
        // 1. Activate the accessory app & make active overlay key WHILE all overlays are still alpha=0
        let current_app = NSRunningApplication::currentApplication();
        #[allow(deprecated)]
        current_app.activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);

        let active_label = overlay_label(active_screen);
        if let Some(active_win) = app_handle.get_webview_window(&active_label) {
            if let Ok(ns_win_ptr) = active_win.ns_window() {
                unsafe {
                    let ns_window = &*(ns_win_ptr as *const NSWindow);
                    ns_window.makeKeyWindow();
                }
            }
        }

        // 2. Reveal all monitor overlays simultaneously in a single vsync pass (zero double-flash)
        for idx in screen_indices {
            let label = overlay_label(idx);
            if let Some(window) = app_handle.get_webview_window(&label) {
                if let Ok(ns_win_ptr) = window.ns_window() {
                    unsafe {
                        let ns_window = &*(ns_win_ptr as *const NSWindow);
                        ns_window.setAlphaValue(1.0);
                    }
                }
            }
        }
    });
}

fn switch_active_screen_internal(app: &AppHandle, screen_index: usize) {
    let should_switch = {
        let state = app.state::<CaptureState>();
        let mut data = match state.0.lock() {
            Ok(d) => d,
            Err(_) => return,
        };
        if !data.is_capturing || data.selection_locked || data.active_screen == screen_index {
            false
        } else if screen_index < data.captures.len() {
            data.active_screen = screen_index;
            true
        } else {
            false
        }
    };

    if !should_switch {
        return;
    }

    #[cfg(target_os = "macos")]
    {
        let app_handle = app.clone();
        let label = overlay_label(screen_index);
        let _ = app.run_on_main_thread(move || {
            use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWindow};
            if let Some(window) = app_handle.get_webview_window(&label) {
                if let Ok(ns_win_ptr) = window.ns_window() {
                    unsafe {
                        let ns_window = &*(ns_win_ptr as *const NSWindow);
                        let current_app = NSRunningApplication::currentApplication();
                        #[allow(deprecated)]
                        current_app.activateWithOptions(
                            NSApplicationActivationOptions::ActivateIgnoringOtherApps,
                        );
                        ns_window.makeKeyAndOrderFront(None);
                    }
                }
            }
        });
    }

    #[cfg(not(target_os = "macos"))]
    {
        let label = overlay_label(screen_index);
        if let Some(window) = app.get_webview_window(&label) {
            let _ = window.set_focus();
        }
    }

    let _ = app.emit("active-screen-changed", screen_index);
}

/// Native 60Hz monitor & focus tracker on macOS during an active capture session:
/// 1. Polls NSEvent::mouseLocation() so cross-monitor overlay switching is instant (~16ms) with zero click.
/// 2. Cancels the capture automatically if the user switches away to another application window
///    (while switching between SketchShot's own monitor overlays keeps the session alive).
#[cfg(target_os = "macos")]
fn start_macos_capture_tracker(app: AppHandle) {
    std::thread::spawn(move || {
        use objc2_app_kit::{NSEvent, NSRunningApplication};

        let mut was_active = false;

        loop {
            let snapshot: Option<(Vec<(usize, ScreenFrame)>, usize, bool)> = {
                let state = app.state::<CaptureState>();
                match state.0.lock() {
                    Ok(data) if data.is_capturing => {
                        let frames = data
                            .captures
                            .iter()
                            .filter_map(|c| c.screen_frame.map(|f| (c.meta.screen_index, f)))
                            .collect();
                        Some((frames, data.active_screen, data.selection_locked))
                    }
                    _ => None,
                }
            };

            let Some((frames, current_active, locked)) = snapshot else {
                break;
            };

            let current_app = NSRunningApplication::currentApplication();
            let app_is_active = current_app.isActive();
            if app_is_active {
                was_active = true;
            } else if was_active {
                // User switched focus to another application window -> cancel capture
                hide_all_overlays(&app);
                break;
            }

            if !locked && frames.len() > 1 {
                let mouse = NSEvent::mouseLocation();
                for (idx, f) in frames {
                    if mouse.x >= f.origin_x
                        && mouse.x < f.origin_x + f.width
                        && mouse.y >= f.origin_y
                        && mouse.y < f.origin_y + f.height
                    {
                        if idx != current_active {
                            switch_active_screen_internal(&app, idx);
                        }
                        break;
                    }
                }
            }

            std::thread::sleep(Duration::from_millis(16));
        }
    });
}

#[cfg(target_os = "windows")]
fn set_windows_overlay_alpha(window: &tauri::WebviewWindow, alpha: u8) {
    use windows::Win32::Foundation::{COLORREF, HWND};
    use windows::Win32::UI::WindowsAndMessaging::{
        GetWindowLongW, SetLayeredWindowAttributes, SetWindowLongW, GWL_EXSTYLE, LWA_ALPHA,
        WS_EX_LAYERED,
    };

    if let Ok(raw) = window.hwnd() {
        let hwnd = HWND(raw.0 as usize as *mut core::ffi::c_void);
        unsafe {
            let ex_style = GetWindowLongW(hwnd, GWL_EXSTYLE);
            if (ex_style & (WS_EX_LAYERED.0 as i32)) == 0 {
                let _ = SetWindowLongW(hwnd, GWL_EXSTYLE, ex_style | (WS_EX_LAYERED.0 as i32));
            }
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA);
        }
    }
}

#[cfg(target_os = "windows")]
fn prepare_windows_hidden_render_window(
    window: &tauri::WebviewWindow,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
) {
    use windows::Win32::Foundation::HWND;
    use windows::Win32::UI::WindowsAndMessaging::{ShowWindow, SW_SHOWNA};

    // 1. Ensure alpha=0 BEFORE showing so DWM never paints a black/stale frame
    set_windows_overlay_alpha(window, 0);
    let _ = window.set_always_on_top(true);
    let _ = window.set_position(PhysicalPosition::new(x, y));
    let _ = window.set_size(PhysicalSize::new(width, height));

    // 2. Wake up the window invisibly (SW_SHOWNA) so WebView2's GPU compositor and
    //    requestAnimationFrame run at full speed while 100% invisible to the user.
    if let Ok(raw) = window.hwnd() {
        let hwnd = HWND(raw.0 as usize as *mut core::ffi::c_void);
        unsafe {
            let _ = ShowWindow(hwnd, SW_SHOWNA);
        }
    }
}

fn hide_all_overlays(app: &AppHandle) {
    if let Ok(mut data) = app.state::<CaptureState>().0.lock() {
        data.is_capturing = false;
        data.selection_locked = false;
        data.captures.clear();
        data.ready_screens.clear();
    }
    hide_overlay_windows(app);
}

fn release_captures_if_idle(app: &AppHandle, seq: u64) {
    if let Ok(mut data) = app.state::<CaptureState>().0.lock() {
        if data.seq == seq && !data.is_capturing {
            data.captures.clear();
            data.ready_screens.clear();
        }
    }
}

fn resolve_desktop_dir(app: &AppHandle) -> Result<std::path::PathBuf, String> {
    if let Ok(dir) = app.path().desktop_dir() {
        return Ok(dir);
    }
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .map_err(|_| "Cannot resolve user home directory".to_string())?;
    Ok(std::path::PathBuf::from(home).join("Desktop"))
}

fn extract_raw_png_bytes(request: &tauri::ipc::Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        tauri::ipc::InvokeBody::Json(_) => Err("Expected raw binary PNG payload".to_string()),
    }
}

fn parse_ipc_header<T: FromStr>(
    request: &tauri::ipc::Request<'_>,
    name: &str,
) -> Result<T, String> {
    request
        .headers()
        .get(name)
        .and_then(|v| v.to_str().ok())
        .and_then(|s| s.parse::<T>().ok())
        .ok_or_else(|| format!("Missing or invalid IPC header: {name}"))
}

fn hide_overlay_windows(app: &AppHandle) {
    for (label, window) in app.webview_windows() {
        if label.starts_with("overlay-") {
            #[cfg(target_os = "macos")]
            {
                let win_clone = window.clone();
                let _ = app.run_on_main_thread(move || {
                    use objc2_app_kit::NSWindow;
                    if let Ok(ns_win_ptr) = win_clone.ns_window() {
                        unsafe {
                            let ns_window = &*(ns_win_ptr as *const NSWindow);
                            ns_window.setAlphaValue(0.0);
                            ns_window.orderOut(None);
                        }
                    }
                });
            }
            #[cfg(target_os = "windows")]
            {
                set_windows_overlay_alpha(&window, 0);
                let _ = window.hide();
            }
            #[cfg(not(any(target_os = "macos", target_os = "windows")))]
            {
                let _ = window.hide();
            }
        }
    }
}

pub fn trigger_capture(app: &AppHandle, mode: &str) -> Result<Vec<CaptureMeta>, String> {
    // 250ms debounce to prevent duplicate shortcut triggers; also toggle off if pressing laser shortcut while already in laser mode
    let should_toggle_off = {
        let state = app.state::<CaptureState>();
        let mut data = state
            .0
            .lock()
            .map_err(|_| "Failed to lock capture state".to_string())?;
        let now = std::time::Instant::now();
        if let Some(prev) = data.last_trigger {
            if now.duration_since(prev) < Duration::from_millis(250) {
                return Ok(Vec::new());
            }
        }
        data.last_trigger = Some(now);
        mode == "laser" && data.is_capturing && data.mode == "laser"
    };

    if should_toggle_off {
        hide_all_overlays(app);
        return Ok(Vec::new());
    }

    hide_all_overlays(app);

    #[cfg(target_os = "macos")]
    let (targets, active_screen) = resolve_macos_screens(app);

    #[cfg(not(target_os = "macos"))]
    let (targets, active_screen): (Vec<ScreenTarget>, usize) = (Vec::new(), 0);

    let state = app.state::<CaptureState>();
    let metas = capture_all_screens(&state, &targets, active_screen, mode)?;

    for meta in &metas {
        let target_frame = targets
            .iter()
            .find(|t| t.screen_index == meta.screen_index)
            .map(|t| t.frame);
        let window = ensure_overlay_window(app, meta.screen_index, target_frame)?;

        #[cfg(target_os = "macos")]
        {
            let win_clone = window.clone();
            let _ = app.run_on_main_thread(move || {
                prepare_macos_hidden_render_window(&win_clone, target_frame);
            });
        }
        #[cfg(target_os = "windows")]
        {
            let _ = target_frame;
            prepare_windows_hidden_render_window(
                &window,
                meta.monitor_x,
                meta.monitor_y,
                meta.width,
                meta.height,
            );
        }
        #[cfg(not(any(target_os = "macos", target_os = "windows")))]
        {
            let _ = target_frame;
            let _ = window.set_position(PhysicalPosition::new(
                meta.monitor_x,
                meta.monitor_y,
            ));
            let _ = window.set_size(PhysicalSize::new(meta.width, meta.height));
        }

        let label = overlay_label(meta.screen_index);
        let _ = app.emit_to(&label, "capture-ready", meta);
    }

    #[cfg(target_os = "macos")]
    start_macos_capture_tracker(app.clone());

    // Other backends keep the window hidden until reveal, which can suspend rendering.
    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        if let Some(first) = metas.first() {
            let expected_seq = first.seq;
            let app_handle = app.clone();
            std::thread::spawn(move || {
                std::thread::sleep(Duration::from_millis(300));
                let fallback_batch: Option<(Vec<usize>, usize)> = {
                    let state = app_handle.state::<CaptureState>();
                    let Ok(mut data) = state.0.lock() else {
                        return;
                    };
                    if !data.is_capturing || data.seq != expected_seq || data.revealed {
                        None
                    } else {
                        data.revealed = true;
                        let indices = data.captures.iter().map(|c| c.meta.screen_index).collect();
                        Some((indices, data.active_screen))
                    }
                };
                if let Some((screen_indices, active_screen)) = fallback_batch {
                    reveal_overlays(&app_handle, screen_indices, active_screen);
                }
            });
        }
    }

    Ok(metas)
}

fn reveal_overlays(app: &AppHandle, screen_indices: Vec<usize>, active_screen: usize) {
    #[cfg(target_os = "macos")]
    {
        present_all_macos_overlays_atomically(app, screen_indices, active_screen);
    }

    #[cfg(target_os = "windows")]
    {
        for idx in screen_indices {
            let label = overlay_label(idx);
            if let Some(window) = app.get_webview_window(&label) {
                if idx == active_screen {
                    let _ = window.set_focus();
                    let _ = window.as_ref().set_focus();
                }
                set_windows_overlay_alpha(&window, 255);
            }
        }
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        for idx in screen_indices {
            let label = overlay_label(idx);
            if let Some(window) = app.get_webview_window(&label) {
                let _ = window.set_always_on_top(true);
                let _ = window.show();
                if idx == active_screen {
                    let _ = window.set_focus();
                }
            }
        }
    }
}

#[tauri::command]
async fn overlay_ready(
    app: AppHandle,
    state: tauri::State<'_, CaptureState>,
    screen_index: usize,
    seq: u64,
) -> Result<(), String> {
    let reveal_batch: Option<(Vec<usize>, usize)> = {
        let mut data = state
            .0
            .lock()
            .map_err(|_| "Failed to lock capture state".to_string())?;
        if !data.is_capturing || data.seq != seq || data.revealed {
            return Ok(());
        }
        data.ready_screens.insert(screen_index);
        if data.ready_screens.len() >= data.captures.len() {
            data.revealed = true;
            let indices = data.captures.iter().map(|c| c.meta.screen_index).collect();
            Some((indices, data.active_screen))
        } else {
            None
        }
    };

    if let Some((screen_indices, active_screen)) = reveal_batch {
        reveal_overlays(&app, screen_indices, active_screen);
    }

    Ok(())
}

#[tauri::command]
fn set_active_screen(app: AppHandle, screen_index: usize) {
    switch_active_screen_internal(&app, screen_index);
}

#[tauri::command]
fn set_selection_locked(state: tauri::State<CaptureState>, locked: bool) -> Result<(), String> {
    let mut data = state
        .0
        .lock()
        .map_err(|_| "Failed to lock capture state".to_string())?;
    data.selection_locked = locked;
    Ok(())
}

#[tauri::command]
fn start_capture(app: AppHandle) -> Result<Vec<CaptureMeta>, String> {
    trigger_capture(&app, "capture")
}

#[tauri::command]
fn get_capture_meta(
    state: tauri::State<CaptureState>,
    screen_index: usize,
) -> Result<Option<CaptureMeta>, String> {
    let data = state
        .0
        .lock()
        .map_err(|_| "Failed to lock capture state".to_string())?;
    Ok(data.captures.get(screen_index).map(|c| {
        let mut meta = c.meta.clone();
        meta.is_active = data.active_screen == screen_index;
        meta
    }))
}

#[tauri::command]
fn cancel_capture(app: AppHandle) {
    hide_all_overlays(&app);
}

#[tauri::command]
fn dismiss_for_copy(app: AppHandle, seq: u64) -> Result<(), String> {
    let state = app.state::<CaptureState>();
    let mut data = state.0.lock().map_err(|e| e.to_string())?;
    if data.seq != seq || !data.is_capturing {
        return Err("Capture has ended".into());
    }
    data.is_capturing = false;
    data.selection_locked = false;
    drop(data);
    hide_overlay_windows(&app);
    Ok(())
}

#[tauri::command]
fn restore_after_copy_error(app: AppHandle, seq: u64) -> Result<(), String> {
    let state = app.state::<CaptureState>();
    let mut data = state.0.lock().map_err(|e| e.to_string())?;
    if data.seq != seq || data.is_capturing {
        return Ok(());
    }
    data.is_capturing = true;
    data.selection_locked = true;
    let active = data.active_screen;
    let screens: Vec<_> = data.captures.iter().map(|c| c.meta.screen_index).collect();
    drop(data);
    for idx in &screens {
        if let Some(window) = app.get_webview_window(&overlay_label(*idx)) {
            window.show().map_err(|e| e.to_string())?;
        }
    }
    reveal_overlays(&app, screens, active);
    #[cfg(target_os = "macos")]
    start_macos_capture_tracker(app);
    Ok(())
}

#[tauri::command]
async fn copy_region(
    app: AppHandle,
    state: tauri::State<'_, CaptureState>,
    seq: u64,
    screen_index: usize,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<(), String> {
    let frame = state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .captures
        .get(screen_index)
        .filter(|frame| frame.meta.seq == seq)
        .cloned()
        .ok_or("Capture has ended")?;
    dismiss_for_copy(app.clone(), seq)?;
    tauri::async_runtime::spawn_blocking(move || {
        write_rgba_to_clipboard(&frame.crop(x, y, width, height))
    })
    .await
    .map_err(|e| e.to_string())??;
    release_captures_if_idle(&app, seq);
    Ok(())
}

#[tauri::command]
async fn save_region(
    app: AppHandle,
    state: tauri::State<'_, CaptureState>,
    screen_index: usize,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<String, String> {
    let frame = state
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .captures
        .get(screen_index)
        .cloned()
        .ok_or_else(|| format!("No active screenshot for monitor #{screen_index}"))?;
    let desktop_dir = resolve_desktop_dir(&app)?;
    let saved_path = tauri::async_runtime::spawn_blocking(move || {
        save_rgba_to_dir(&desktop_dir, &frame.crop(x, y, width, height))
    })
    .await
    .map_err(|e| e.to_string())??;
    hide_all_overlays(&app);
    Ok(saved_path)
}

#[tauri::command]
async fn copy_annotated_png(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<(), String> {
    let png_bytes = extract_raw_png_bytes(&request)?;
    let seq = parse_ipc_header::<u64>(&request, "x-capture-seq").ok();
    tauri::async_runtime::spawn_blocking(move || write_png_bytes_to_clipboard(&png_bytes))
        .await
        .map_err(|e| e.to_string())??;
    if let Some(seq) = seq {
        release_captures_if_idle(&app, seq);
    }
    Ok(())
}

#[tauri::command]
async fn save_annotated_png(
    app: AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<String, String> {
    let png_bytes = extract_raw_png_bytes(&request)?;
    let desktop_dir = resolve_desktop_dir(&app)?;
    let saved_path = tauri::async_runtime::spawn_blocking(move || {
        save_png_bytes_to_dir(&desktop_dir, &png_bytes)
    })
    .await
    .map_err(|e| e.to_string())??;
    hide_all_overlays(&app);
    Ok(saved_path)
}

#[tauri::command]
fn copy_text(text: String) -> Result<(), String> {
    write_text_to_clipboard(&text)
}

fn create_pin_window(
    app: &AppHandle,
    pin_state: &PinState,
    png_bytes: Vec<u8>,
    logical_width: f64,
    logical_height: f64,
) -> Result<u64, String> {
    let pin_id = {
        let mut store = pin_state
            .0
            .lock()
            .map_err(|_| "Failed to lock pin state".to_string())?;
        let id = store.next_id;
        store.next_id += 1;
        store.images.insert(id, png_bytes);
        id
    };

    let label = format!("pin-{pin_id}");
    let w = logical_width.max(60.0);
    let h = logical_height.max(40.0);
    let url = format!("index.html?pin={pin_id}&w={}&h={}", w.round() as u32, h.round() as u32);

    let window = WebviewWindowBuilder::new(app, &label, WebviewUrl::App(url.into()))
        .title(format!("SketchShot Pin #{pin_id}"))
        .inner_size(w, h)
        .decorations(false)
        .always_on_top(true)
        .resizable(true)
        .shadow(true)
        .skip_taskbar(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to create pin window: {e}"))?;

    let app_for_destroy = app.clone();
    window.on_window_event(move |event| {
        if let tauri::WindowEvent::Destroyed = event {
            if let Ok(mut store) = app_for_destroy.state::<PinState>().0.lock() {
                store.images.remove(&pin_id);
            }
        }
    });

    #[cfg(target_os = "macos")]
    {
        let win_clone = window.clone();
        let _ = app.run_on_main_thread(move || {
            use objc2_app_kit::{NSWindow, NSWindowCollectionBehavior};
            if let Ok(ns_win_ptr) = win_clone.ns_window() {
                unsafe {
                    let ns_window = &*(ns_win_ptr as *const NSWindow);
                    ns_window.setHidesOnDeactivate(false);
                    ns_window.setCollectionBehavior(
                        NSWindowCollectionBehavior::CanJoinAllSpaces
                            | NSWindowCollectionBehavior::FullScreenAuxiliary,
                    );
                }
            }
        });
    }

    Ok(pin_id)
}

#[tauri::command]
async fn pin_region(
    app: AppHandle,
    state: tauri::State<'_, CaptureState>,
    pin_state: tauri::State<'_, PinState>,
    screen_index: usize,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<u64, String> {
    use image::{
        codecs::png::{CompressionType, FilterType, PngEncoder},
        ColorType, ImageEncoder,
    };

    let cropped = crop_rgba_region(&state, screen_index, x, y, width, height)?;
    let mut png_bytes = Vec::with_capacity((cropped.width() * cropped.height()) as usize);
    let encoder =
        PngEncoder::new_with_quality(&mut png_bytes, CompressionType::Fast, FilterType::NoFilter);
    encoder
        .write_image(
            cropped.as_raw(),
            cropped.width(),
            cropped.height(),
            ColorType::Rgba8.into(),
        )
        .map_err(|e| format!("Failed to encode pin PNG: {e}"))?;

    hide_all_overlays(&app);
    create_pin_window(&app, &pin_state, png_bytes, width, height)
}

#[tauri::command]
async fn pin_annotated_png(
    app: AppHandle,
    pin_state: tauri::State<'_, PinState>,
    request: tauri::ipc::Request<'_>,
) -> Result<u64, String> {
    let png_bytes = extract_raw_png_bytes(&request)?;
    let width = parse_ipc_header::<f64>(&request, "x-pin-width")?;
    let height = parse_ipc_header::<f64>(&request, "x-pin-height")?;
    hide_all_overlays(&app);
    create_pin_window(&app, &pin_state, png_bytes, width, height)
}

#[tauri::command]
fn copy_pin_image(pin_state: tauri::State<PinState>, pin_id: u64) -> Result<(), String> {
    let bytes = {
        let store = pin_state
            .0
            .lock()
            .map_err(|_| "Failed to lock pin state".to_string())?;
        store
            .images
            .get(&pin_id)
            .cloned()
            .ok_or_else(|| "Pinned image not found".to_string())?
    };
    write_png_bytes_to_clipboard(&bytes)
}

#[tauri::command]
fn close_pin_window(
    app: AppHandle,
    pin_state: tauri::State<PinState>,
    pin_id: u64,
) -> Result<(), String> {
    if let Ok(mut store) = pin_state.0.lock() {
        store.images.remove(&pin_id);
    }
    let label = format!("pin-{pin_id}");
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.close();
    }
    Ok(())
}

fn build_tray_menu(app: &AppHandle, settings: &AppSettings) -> Result<Menu<tauri::Wry>, String> {
    let badge = format_shortcut_badge(&settings.capture_shortcut);
    let laser_badge = format_shortcut_badge(&settings.laser_shortcut);
    let is_zh = settings.language == "zh-CN";

    let capture_label = if is_zh {
        format!("开始截图 ({badge})")
    } else {
        format!("Capture Screenshot ({badge})")
    };
    let laser_label = if is_zh {
        format!("激光笔演示 ({laser_badge})")
    } else {
        format!("Laser Pointer ({laser_badge})")
    };
    let settings_label = if is_zh {
        "偏好设置..."
    } else {
        "Preferences..."
    };
    let check_updates_label = if is_zh {
        "检查更新..."
    } else {
        "Check for Updates..."
    };
    let quit_label = if is_zh {
        "退出 SketchShot"
    } else {
        "Quit SketchShot"
    };

    let capture_item = MenuItem::with_id(app, "capture", capture_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let laser_item = MenuItem::with_id(app, "laser", laser_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let settings_item = MenuItem::with_id(app, "settings", settings_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let check_updates_item =
        MenuItem::with_id(app, "check_updates", check_updates_label, true, None::<&str>)
            .map_err(|e| e.to_string())?;
    let quit_item =
        MenuItem::with_id(app, "quit", quit_label, true, None::<&str>).map_err(|e| e.to_string())?;

    Menu::with_items(
        app,
        &[
            &capture_item,
            &laser_item,
            &settings_item,
            &check_updates_item,
            &quit_item,
        ],
    )
    .map_err(|e| e.to_string())
}

fn refresh_tray_menu(app: &AppHandle, settings: &AppSettings) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_tray_menu(app, settings) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn open_settings_window_internal(app: &AppHandle, check_update: bool) -> Result<(), String> {
    if let Some(existing) = app.get_webview_window("settings") {
        let _ = existing.show();
        let _ = existing.unminimize();
        #[cfg(target_os = "macos")]
        {
            let win_clone = existing.clone();
            let _ = app.run_on_main_thread(move || {
                use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWindow};
                let current_app = NSRunningApplication::currentApplication();
                #[allow(deprecated)]
                current_app.activateWithOptions(
                    NSApplicationActivationOptions::ActivateIgnoringOtherApps,
                );
                if let Ok(ptr) = win_clone.ns_window() {
                    unsafe {
                        let ns_window = &*(ptr as *const NSWindow);
                        ns_window.makeKeyAndOrderFront(None);
                    }
                }
            });
        }
        #[cfg(not(target_os = "macos"))]
        {
            let _ = existing.set_focus();
        }
        if check_update {
            let _ = app.emit_to("settings", "trigger-update-check", ());
        }
        return Ok(());
    }

    let url = if check_update {
        "index.html?settings=1&checkUpdate=1"
    } else {
        "index.html?settings=1"
    };
    let _window = WebviewWindowBuilder::new(app, "settings", WebviewUrl::App(url.into()))
        .title("SketchShot")
        .inner_size(720.0, 520.0)
        .min_inner_size(660.0, 460.0)
        .resizable(true)
        .center()
        .build()
        .map_err(|e| format!("Failed to open Preferences window: {e}"))?;

    #[cfg(target_os = "macos")]
    {
        let win_clone = _window.clone();
        let _ = app.run_on_main_thread(move || {
            use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWindow};
            let current_app = NSRunningApplication::currentApplication();
            #[allow(deprecated)]
            current_app
                .activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
            if let Ok(ptr) = win_clone.ns_window() {
                unsafe {
                    let ns_window = &*(ptr as *const NSWindow);
                    ns_window.makeKeyAndOrderFront(None);
                }
            }
        });
    }

    Ok(())
}

fn apply_shortcuts(
    app: &AppHandle,
    prev_capture: &str,
    prev_laser: &str,
    next_capture: &str,
    next_laser: &str,
) -> Result<(), String> {
    let cap = next_capture.trim();
    let laser = next_laser.trim();
    if cap.is_empty() || laser.is_empty() {
        return Err("Shortcut cannot be empty".to_string());
    }
    if cap.eq_ignore_ascii_case(laser) {
        return Err("Capture and Laser shortcuts cannot be the same".to_string());
    }
    let _ = app.global_shortcut().unregister_all();
    if let Err(err) = app.global_shortcut().register(cap) {
        let _ = app.global_shortcut().register(prev_capture);
        let _ = app.global_shortcut().register(prev_laser);
        return Err(format!("Failed to register capture shortcut '{cap}': {err}"));
    }
    if let Err(err) = app.global_shortcut().register(laser) {
        let _ = app.global_shortcut().unregister_all();
        let _ = app.global_shortcut().register(prev_capture);
        let _ = app.global_shortcut().register(prev_laser);
        return Err(format!("Failed to register laser shortcut '{laser}': {err}"));
    }
    Ok(())
}

fn sync_autostart(app: &AppHandle, enabled: bool) -> Result<(), String> {
    let manager = app.autolaunch();
    if enabled {
        manager
            .enable()
            .map_err(|e| format!("Failed to enable launch at login: {e}"))?;
    } else if manager.is_enabled().unwrap_or(false) {
        manager
            .disable()
            .map_err(|e| format!("Failed to disable launch at login: {e}"))?;
    }
    Ok(())
}

#[tauri::command]
async fn open_settings(app: AppHandle) -> Result<(), String> {
    open_settings_window_internal(&app, false)
}

#[tauri::command]
fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn get_pending_update(state: tauri::State<UpdateState>) -> Option<UpdateInfo> {
    state.pending.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
fn is_update_downloading(state: tauri::State<UpdateState>) -> bool {
    state.is_downloading.load(Ordering::SeqCst)
}

#[tauri::command]
async fn check_for_update(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<UpdateInfo, String> {
    // If a download is already in progress, return cached pending update without re-checking
    if state.is_downloading.load(Ordering::SeqCst) {
        if let Ok(guard) = state.pending.lock() {
            if let Some(info) = guard.clone() {
                return Ok(info);
            }
        }
    }

    let current_version = app.package_info().version.to_string();
    let updater = app
        .updater()
        .map_err(|e| format!("Failed to initialize updater: {e}"))?;
    let maybe_update = updater
        .check()
        .await
        .map_err(|e| format!("Failed to check for updates: {e}"))?;

    let info = match maybe_update {
        Some(update) => UpdateInfo {
            available: true,
            current_version,
            version: Some(update.version),
            notes: update.body,
            pub_date: update.date.map(|d| d.to_string()),
        },
        None => UpdateInfo {
            available: false,
            current_version,
            version: None,
            notes: None,
            pub_date: None,
        },
    };

    if let Ok(mut guard) = state.pending.lock() {
        *guard = if info.available {
            Some(info.clone())
        } else {
            None
        };
    }

    Ok(info)
}

#[tauri::command]
async fn install_update(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<(), String> {
    // Atomic single-flight guard: if an update is already downloading, do NOT start a duplicate download
    if state.is_downloading.swap(true, Ordering::SeqCst) {
        return Ok(());
    }
    let _guard = DownloadGuard(&state.is_downloading);

    let updater = app
        .updater()
        .map_err(|e| format!("Failed to initialize updater: {e}"))?;
    let update = updater
        .check()
        .await
        .map_err(|e| format!("Failed to fetch update metadata: {e}"))?
        .ok_or_else(|| "Already on the latest version".to_string())?;

    let app_for_progress = app.clone();
    let app_for_finish = app.clone();
    let mut downloaded: u64 = 0;

    update
        .download_and_install(
            move |chunk_length, content_length| {
                downloaded = downloaded.saturating_add(chunk_length as u64);
                let _ = app_for_progress.emit(
                    "update-download-progress",
                    UpdateProgress {
                        downloaded,
                        total: content_length,
                    },
                );
            },
            move || {
                let _ = app_for_finish.emit("update-download-finished", ());
            },
        )
        .await
        .map_err(|e| format!("Failed to download & install update: {e}"))?;

    app.restart();
}

#[tauri::command]
fn get_settings(app: AppHandle, state: tauri::State<SettingsState>) -> Result<AppSettings, String> {
    let mut settings = state
        .0
        .lock()
        .map_err(|_| "Failed to lock settings state".to_string())?
        .clone();
    if let Ok(actual) = app.autolaunch().is_enabled() {
        settings.launch_at_login = actual;
    }
    Ok(settings)
}

#[tauri::command]
fn update_settings(
    app: AppHandle,
    state: tauri::State<SettingsState>,
    next_settings: AppSettings,
) -> Result<AppSettings, String> {
    let (prev_shortcut, prev_laser, prev_autostart) = {
        let current = state
            .0
            .lock()
            .map_err(|_| "Failed to lock settings state".to_string())?;
        (
            current.capture_shortcut.clone(),
            current.laser_shortcut.clone(),
            current.launch_at_login,
        )
    };

    if prev_shortcut != next_settings.capture_shortcut || prev_laser != next_settings.laser_shortcut {
        apply_shortcuts(
            &app,
            &prev_shortcut,
            &prev_laser,
            &next_settings.capture_shortcut,
            &next_settings.laser_shortcut,
        )?;
    }

    if prev_autostart != next_settings.launch_at_login {
        sync_autostart(&app, next_settings.launch_at_login)?;
    }

    save_settings_to_disk(&app, &next_settings)?;

    {
        let mut current = state
            .0
            .lock()
            .map_err(|_| "Failed to lock settings state".to_string())?;
        *current = next_settings.clone();
    }

    refresh_tray_menu(&app, &next_settings);
    let _ = app.emit("settings-changed", &next_settings);
    Ok(next_settings)
}

#[tauri::command]
async fn test_translation(settings: AppSettings) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || test_translation_settings(&settings))
        .await
        .map_err(|e| format!("Translation test task failed: {e}"))?
}

#[tauri::command]
async fn translate_region(
    state: tauri::State<'_, CaptureState>,
    settings_state: tauri::State<'_, SettingsState>,
    screen_index: usize,
    x: f64,
    y: f64,
    width: f64,
    height: f64,
) -> Result<Vec<TranslatedBlock>, String> {
    let cropped = crop_rgba_region(&state, screen_index, x, y, width, height)?;
    let settings = settings_state
        .0
        .lock()
        .map_err(|_| "Failed to lock settings state".to_string())?
        .clone();

    tauri::async_runtime::spawn_blocking(move || {
        let blocks = recognize_text_blocks(&cropped)?;
        if blocks.is_empty() {
            return Ok(Vec::new());
        }
        translate_ocr_blocks(blocks, &settings)
    })
    .await
    .map_err(|e| format!("Translation worker failed: {e}"))?
}

#[cfg(target_os = "macos")]
fn ensure_macos_screen_recording_permission() {
    unsafe extern "C" {
        fn CGPreflightScreenCaptureAccess() -> bool;
        fn CGRequestScreenCaptureAccess() -> bool;
    }
    unsafe {
        if !CGPreflightScreenCaptureAccess() {
            let _ = CGRequestScreenCaptureAccess();
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(CaptureState::default())
        .manage(PinState::default())
        .manage(SettingsState::default())
        .manage(UpdateState::default())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            Some(vec![]),
        ))
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(
            tauri_plugin_global_shortcut::Builder::new()
                .with_handler(|app, shortcut, event| {
                    if event.state() == ShortcutState::Pressed {
                        let is_laser = app
                            .state::<SettingsState>()
                            .0
                            .lock()
                            .ok()
                            .and_then(|s| Shortcut::from_str(s.laser_shortcut.as_str()).ok())
                            .map(|laser_sc| laser_sc == *shortcut)
                            .unwrap_or(false);
                        let mode = if is_laser { "laser" } else { "capture" };
                        let app_handle = app.clone();
                        std::thread::spawn(move || {
                            if let Err(err) = trigger_capture(&app_handle, mode) {
                                eprintln!("[SketchShot] {mode} failed: {err}");
                            }
                        });
                    }
                })
                .build(),
        )
        .register_uri_scheme_protocol("sketchshot", |ctx, request| {
            let path = request.uri().path();
            let app = ctx.app_handle();

            if let Some(rest) = path.strip_prefix("/pin/") {
                let pin_id: u64 = rest.trim_end_matches(".png").parse().unwrap_or(0);
                let pin_state = app.state::<PinState>();
                let bytes = match pin_state.0.lock() {
                    Ok(store) => store.images.get(&pin_id).cloned().unwrap_or_default(),
                    Err(_) => Vec::new(),
                };
                if bytes.is_empty() {
                    return Response::builder()
                        .status(StatusCode::NOT_FOUND)
                        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                        .body(Vec::new())
                        .unwrap();
                }
                return Response::builder()
                    .status(StatusCode::OK)
                    .header(header::CONTENT_TYPE, "image/png")
                    .header(header::CACHE_CONTROL, "no-store")
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .body(bytes)
                    .unwrap();
            }

            // Expected path: /screen/<index>.bmp
            let screen_index: usize = path
                .trim_start_matches("/screen/")
                .trim_end_matches(".bmp")
                .parse()
                .unwrap_or(0);

            let state = app.state::<CaptureState>();
            let bytes = match state.0.lock() {
                Ok(data) => data
                    .captures
                    .get(screen_index)
                    .map(|c| c.bmp_bytes.clone())
                    .unwrap_or_default(),
                Err(_) => Vec::new(),
            };

            if bytes.is_empty() {
                return Response::builder()
                    .status(StatusCode::NOT_FOUND)
                    .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                    .body(Vec::new())
                    .unwrap();
            }

            Response::builder()
                .status(StatusCode::OK)
                .header(header::CONTENT_TYPE, "image/bmp")
                .header(header::CACHE_CONTROL, "no-store")
                .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
                .body(bytes)
                .unwrap()
        })
        .setup(|app| {
            // 1. Set Accessory policy BEFORE creating any window on macOS
            #[cfg(target_os = "macos")]
            {
                app.set_activation_policy(tauri::ActivationPolicy::Accessory);
                ensure_macos_screen_recording_permission();
            }

            // 2. Pre-warm one hidden overlay window per connected monitor at exact bounds
            let monitor_count = app
                .available_monitors()
                .map(|m| m.len().max(1))
                .unwrap_or(1);

            for idx in 0..monitor_count {
                let _ = ensure_overlay_window(app.handle(), idx, None)?;
            }

            // Load persisted settings into memory
            let loaded_settings = load_settings_from_disk(app.handle());
            if let Ok(mut guard) = app.state::<SettingsState>().0.lock() {
                *guard = loaded_settings.clone();
            }

            // Register configured global shortcuts (fallback to defaults if invalid)
            if let Err(err) = app
                .global_shortcut()
                .register(loaded_settings.capture_shortcut.as_str())
            {
                eprintln!(
                    "[SketchShot] failed to register capture shortcut '{}': {err}; falling back to default",
                    loaded_settings.capture_shortcut
                );
                let _ = app.global_shortcut().register(DEFAULT_SHORTCUT);
            }
            if !loaded_settings
                .laser_shortcut
                .eq_ignore_ascii_case(&loaded_settings.capture_shortcut)
            {
                if let Err(err) = app
                    .global_shortcut()
                    .register(loaded_settings.laser_shortcut.as_str())
                {
                    eprintln!(
                        "[SketchShot] failed to register laser shortcut '{}': {err}; falling back to default",
                        loaded_settings.laser_shortcut
                    );
                    let _ = app.global_shortcut().register(DEFAULT_LASER_SHORTCUT);
                }
            }

            // Setup system tray icon & localized menu
            let menu = build_tray_menu(app.handle(), &loaded_settings)
                .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;

            let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
                .menu(&menu)
                .tooltip("SketchShot")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "capture" => {
                        let app_handle = app.clone();
                        std::thread::spawn(move || {
                            if let Err(err) = trigger_capture(&app_handle, "capture") {
                                eprintln!("[SketchShot] tray capture failed: {err}");
                            }
                        });
                    }
                    "laser" => {
                        let app_handle = app.clone();
                        std::thread::spawn(move || {
                            if let Err(err) = trigger_capture(&app_handle, "laser") {
                                eprintln!("[SketchShot] tray laser failed: {err}");
                            }
                        });
                    }
                    "settings" => {
                        if let Err(err) = open_settings_window_internal(app, false) {
                            eprintln!("[SketchShot] failed to open preferences: {err}");
                        }
                    }
                    "check_updates" => {
                        if let Err(err) = open_settings_window_internal(app, true) {
                            eprintln!("[SketchShot] failed to open update check: {err}");
                        }
                    }
                    "quit" => {
                        app.exit(0);
                    }
                    _ => {}
                });

            #[cfg(target_os = "macos")]
            {
                if let Ok(tray_img) =
                    tauri::image::Image::from_bytes(include_bytes!("../icons/tray-icon.png"))
                {
                    tray_builder = tray_builder.icon_templated(tray_img);
                } else if let Some(icon) = app.default_window_icon().cloned() {
                    tray_builder = tray_builder.icon(icon);
                }
            }
            #[cfg(not(target_os = "macos"))]
            {
                if let Some(icon) = app.default_window_icon().cloned() {
                    tray_builder = tray_builder.icon(icon);
                }
            }
            tray_builder.build(app)?;

            // Background silent update check on startup (if enabled)
            if loaded_settings.auto_check_updates {
                let app_handle = app.handle().clone();
                std::thread::spawn(move || {
                    std::thread::sleep(Duration::from_secs(5));
                    tauri::async_runtime::spawn(async move {
                        let Ok(updater) = app_handle.updater() else {
                            return;
                        };
                        if let Ok(Some(update)) = updater.check().await {
                            let info = UpdateInfo {
                                available: true,
                                current_version: app_handle.package_info().version.to_string(),
                                version: Some(update.version),
                                notes: update.body,
                                pub_date: update.date.map(|d| d.to_string()),
                            };
                            if let Ok(mut guard) = app_handle.state::<UpdateState>().pending.lock() {
                                *guard = Some(info.clone());
                            }
                            let _ = open_settings_window_internal(&app_handle, false);
                            let _ = app_handle.emit_to("settings", "update-available", &info);
                        }
                    });
                });
            }

            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            start_capture,
            overlay_ready,
            set_active_screen,
            set_selection_locked,
            get_capture_meta,
            cancel_capture,
            dismiss_for_copy,
            restore_after_copy_error,
            copy_region,
            save_region,
            copy_annotated_png,
            save_annotated_png,
            copy_text,
            pin_region,
            pin_annotated_png,
            copy_pin_image,
            close_pin_window,
            open_settings,
            get_app_version,
            get_pending_update,
            is_update_downloading,
            check_for_update,
            install_update,
            get_settings,
            update_settings,
            test_translation,
            translate_region
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
