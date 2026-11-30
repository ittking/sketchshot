use serde::Serialize;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_updater::UpdaterExt;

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
pub struct UpdateState {
    pending: Mutex<Option<UpdateInfo>>,
    is_downloading: AtomicBool,
}

struct DownloadGuard<'a>(&'a AtomicBool);
impl Drop for DownloadGuard<'_> {
    fn drop(&mut self) {
        self.0.store(false, Ordering::SeqCst);
    }
}

pub fn spawn_startup_update_check(
    app: AppHandle,
    on_update_available: impl Fn(&AppHandle, &UpdateInfo) + Send + 'static,
) {
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(5));
        tauri::async_runtime::spawn(async move {
            let Ok(updater) = app.updater() else {
                return;
            };
            if let Ok(Some(update)) = updater.check().await {
                let info = UpdateInfo {
                    available: true,
                    current_version: app.package_info().version.to_string(),
                    version: Some(update.version),
                    notes: update.body,
                    pub_date: update.date.map(|d| d.to_string()),
                };
                if let Ok(mut guard) = app.state::<UpdateState>().pending.lock() {
                    *guard = Some(info.clone());
                }
                on_update_available(&app, &info);
            }
        });
    });
}

#[tauri::command]
pub fn get_app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
pub fn get_pending_update(state: tauri::State<UpdateState>) -> Option<UpdateInfo> {
    state.pending.lock().ok().and_then(|g| g.clone())
}

#[tauri::command]
pub fn is_update_downloading(state: tauri::State<UpdateState>) -> bool {
    state.is_downloading.load(Ordering::SeqCst)
}

#[tauri::command]
pub async fn check_for_update(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<UpdateInfo, String> {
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
pub async fn install_update(
    app: AppHandle,
    state: tauri::State<'_, UpdateState>,
) -> Result<(), String> {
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
