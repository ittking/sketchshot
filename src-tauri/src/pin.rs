use crate::clipboard::{
    pick_save_png_path, save_png_bytes_to_path, write_png_bytes_to_clipboard,
};
use std::collections::HashMap;
use std::sync::Mutex;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

struct PinStore {
    next_id: u64,
    images: HashMap<u64, Vec<u8>>,
}

pub struct PinState(Mutex<PinStore>);

impl Default for PinState {
    fn default() -> Self {
        Self(Mutex::new(PinStore {
            next_id: 1,
            images: HashMap::new(),
        }))
    }
}

impl PinState {
    pub fn get_image(&self, pin_id: u64) -> Option<Vec<u8>> {
        self.0
            .lock()
            .ok()
            .and_then(|store| store.images.get(&pin_id).cloned())
    }

    pub fn remove_image(&self, pin_id: u64) {
        if let Ok(mut store) = self.0.lock() {
            store.images.remove(&pin_id);
        }
    }
}

pub fn create_pin_window(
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
    let url = format!(
        "index.html?pin={pin_id}&w={}&h={}",
        w.round() as u32,
        h.round() as u32
    );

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
            app_for_destroy.state::<PinState>().remove_image(pin_id);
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
pub fn copy_pin_image(pin_state: tauri::State<PinState>, pin_id: u64) -> Result<(), String> {
    let bytes = pin_state
        .get_image(pin_id)
        .ok_or_else(|| "Pinned image not found".to_string())?;
    write_png_bytes_to_clipboard(&bytes)
}

#[tauri::command]
pub async fn save_pin_image(
    app: AppHandle,
    pin_state: tauri::State<'_, PinState>,
    pin_id: u64,
) -> Result<Option<String>, String> {
    let bytes = pin_state
        .get_image(pin_id)
        .ok_or_else(|| "Pinned image not found".to_string())?;

    let Some(path) = pick_save_png_path(&app).await? else {
        return Ok(None);
    };

    let saved = tauri::async_runtime::spawn_blocking(move || save_png_bytes_to_path(&path, &bytes))
        .await
        .map_err(|e| e.to_string())??;

    Ok(Some(saved))
}

#[tauri::command]
pub fn close_pin_window(
    app: AppHandle,
    pin_state: tauri::State<PinState>,
    pin_id: u64,
) -> Result<(), String> {
    pin_state.remove_image(pin_id);
    let label = format!("pin-{pin_id}");
    if let Some(window) = app.get_webview_window(&label) {
        let _ = window.close();
    }
    Ok(())
}
