use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub const DEFAULT_SHORTCUT: &str = "CommandOrControl+Shift+X";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_shortcut")]
    pub capture_shortcut: String,
    #[serde(default = "default_target_language")]
    pub target_language: String,
    #[serde(default = "default_translation_provider")]
    pub translation_provider: String,
    #[serde(default = "default_ai_base_url")]
    pub ai_base_url: String,
    #[serde(default)]
    pub ai_api_key: String,
    #[serde(default = "default_ai_model")]
    pub ai_model: String,
    #[serde(default)]
    pub launch_at_login: bool,
    #[serde(default = "default_auto_check_updates")]
    pub auto_check_updates: bool,
}

fn default_auto_check_updates() -> bool {
    true
}

fn default_language() -> String {
    "en".to_string()
}

fn default_shortcut() -> String {
    DEFAULT_SHORTCUT.to_string()
}

fn default_target_language() -> String {
    "zh-CN".to_string()
}

fn default_translation_provider() -> String {
    "builtin".to_string()
}

fn default_ai_base_url() -> String {
    "https://api.openai.com/v1".to_string()
}

fn default_ai_model() -> String {
    "gpt-4o-mini".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: default_language(),
            capture_shortcut: default_shortcut(),
            target_language: default_target_language(),
            translation_provider: default_translation_provider(),
            ai_base_url: default_ai_base_url(),
            ai_api_key: String::new(),
            ai_model: default_ai_model(),
            launch_at_login: false,
            auto_check_updates: default_auto_check_updates(),
        }
    }
}

pub struct SettingsState(pub Mutex<AppSettings>);

impl Default for SettingsState {
    fn default() -> Self {
        Self(Mutex::new(AppSettings::default()))
    }
}

fn settings_file_path(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app
        .path()
        .app_config_dir()
        .map_err(|e| format!("Failed to resolve app config directory: {e}"))?;
    fs::create_dir_all(&dir).map_err(|e| format!("Failed to create config dir: {e}"))?;
    Ok(dir.join("settings.json"))
}

pub fn load_settings_from_disk(app: &AppHandle) -> AppSettings {
    let Ok(path) = settings_file_path(app) else {
        return AppSettings::default();
    };
    let Ok(content) = fs::read_to_string(path) else {
        return AppSettings::default();
    };
    serde_json::from_str::<AppSettings>(&content).unwrap_or_default()
}

pub fn save_settings_to_disk(app: &AppHandle, settings: &AppSettings) -> Result<(), String> {
    let path = settings_file_path(app)?;
    let json = serde_json::to_string_pretty(settings)
        .map_err(|e| format!("Failed to serialize settings: {e}"))?;
    fs::write(&path, json).map_err(|e| format!("Failed to write settings file: {e}"))
}

pub fn format_shortcut_badge(shortcut: &str) -> String {
    #[cfg(target_os = "macos")]
    {
        shortcut
            .replace("CommandOrControl", "⌘")
            .replace("Super", "⌘")
            .replace("Command", "⌘")
            .replace("Control", "⌃")
            .replace("Shift", "⇧")
            .replace("Alt", "⌥")
            .replace('+', "")
    }
    #[cfg(not(target_os = "macos"))]
    {
        shortcut
            .replace("CommandOrControl", "Ctrl")
            .replace("Super", "Win")
    }
}
