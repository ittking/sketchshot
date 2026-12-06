use crate::capture::{CaptureState, ScreenFrame, ScreenTarget};
use crate::overlay::{hide_all_overlays, overlay_label, switch_active_screen_internal};
use std::time::Duration;
use tauri::{AppHandle, Manager};

pub fn configure_overlay_window(window: &tauri::WebviewWindow) {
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

pub fn apply_window_frame(window: &tauri::WebviewWindow, frame: ScreenFrame) {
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

pub fn resolve_screens(app: &AppHandle) -> (Vec<ScreenTarget>, usize) {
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

pub fn prepare_hidden_render_window(window: &tauri::WebviewWindow, frame: Option<ScreenFrame>) {
    use objc2_app_kit::NSWindow;

    configure_overlay_window(window);
    if let Some(f) = frame {
        apply_window_frame(window, f);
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

pub fn present_all_overlays_atomically(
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

pub fn focus_window(app: &AppHandle, window: &tauri::WebviewWindow) {
    let win_clone = window.clone();
    let _ = app.run_on_main_thread(move || {
        use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication, NSWindow};
        let current_app = NSRunningApplication::currentApplication();
        #[allow(deprecated)]
        current_app.activateWithOptions(NSApplicationActivationOptions::ActivateIgnoringOtherApps);
        if let Ok(ns_win_ptr) = win_clone.ns_window() {
            unsafe {
                let ns_window = &*(ns_win_ptr as *const NSWindow);
                ns_window.makeKeyAndOrderFront(None);
            }
        }
    });
}

pub fn hide_overlay_window(app: &AppHandle, window: &tauri::WebviewWindow) {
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

pub fn configure_pin_window(app: &AppHandle, window: &tauri::WebviewWindow) {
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

/// Native 60Hz monitor & focus tracker on macOS during an active capture session:
/// 1. Polls NSEvent::mouseLocation() so cross-monitor overlay switching is instant (~16ms) with zero click.
/// 2. Cancels the capture automatically if the user switches away to another application window
///    (while switching between SketchShot's own monitor overlays keeps the session alive).
pub fn start_capture_tracker(app: AppHandle) {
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
                // User switched focus to another application window -> cancel capture & release buffers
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

pub fn ensure_screen_recording_permission() {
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
