use serde::{Deserialize, Serialize};
use std::fs;
use std::path::PathBuf;
use std::sync::Mutex;
use tauri::{AppHandle, Manager};

pub const DEFAULT_SHORTCUT: &str = "CommandOrControl+Shift+X";
pub const DEFAULT_LASER_SHORTCUT: &str = "CommandOrControl+Shift+L";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AppSettings {
    #[serde(default = "default_language")]
    pub language: String,
    #[serde(default = "default_shortcut")]
    pub capture_shortcut: String,
    #[serde(default = "default_laser_shortcut")]
    pub laser_shortcut: String,
    #[serde(default = "default_translation_enabled")]
    pub translation_enabled: bool,
    #[serde(default = "default_target_language")]
    pub target_language: String,
    #[serde(default)]
    pub launch_at_login: bool,
    #[serde(default = "default_auto_check_updates")]
    pub auto_check_updates: bool,
}

fn default_laser_shortcut() -> String {
    DEFAULT_LASER_SHORTCUT.to_string()
}

fn default_translation_enabled() -> bool {
    true
}

fn default_auto_check_updates() -> bool {
    true
}

fn default_language() -> String {
    #[cfg(target_os = "windows")]
    {
        // A LANGID stores the primary language in its low ten bits (Chinese = 4).
        let ui_language = unsafe { windows::Win32::Globalization::GetUserDefaultUILanguage() };
        if ui_language & 0x03ff == 0x04 {
            return "zh-CN".into();
        }
    }
    #[cfg(target_os = "macos")]
    if let Some(first) = objc2_foundation::NSLocale::preferredLanguages().firstObject() {
        if first.to_string().split(['-', '_']).next()
            .is_some_and(|language| language.eq_ignore_ascii_case("zh"))
        {
            return "zh-CN".into();
        }
    }
    "en".into()
}

fn default_shortcut() -> String {
    DEFAULT_SHORTCUT.to_string()
}

fn default_target_language() -> String {
    "zh-CN".to_string()
}

impl Default for AppSettings {
    fn default() -> Self {
        Self {
            language: default_language(),
            capture_shortcut: default_shortcut(),
            laser_shortcut: default_laser_shortcut(),
            translation_enabled: default_translation_enabled(),
            target_language: default_target_language(),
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_settings_json_deserializes_with_defaults() {
        let legacy_json = r#"{
            "language": "zh-CN",
            "captureShortcut": "CommandOrControl+Shift+A",
            "unknownLegacyField": "ignored"
        }"#;

        let parsed: AppSettings = serde_json::from_str(legacy_json).expect("deserialize");
        assert_eq!(parsed.language, "zh-CN");
        assert_eq!(parsed.capture_shortcut, "CommandOrControl+Shift+A");
        assert_eq!(parsed.laser_shortcut, DEFAULT_LASER_SHORTCUT);
        assert!(parsed.translation_enabled);
        assert!(parsed.auto_check_updates);
        assert_eq!(parsed.target_language, "zh-CN");
    }

    #[test]
    fn format_shortcut_badge_matches_platform() {
        let badge = format_shortcut_badge("CommandOrControl+Shift+X");
        #[cfg(target_os = "macos")]
        assert_eq!(badge, "⌘⇧X");
        #[cfg(not(target_os = "macos"))]
        assert_eq!(badge, "Ctrl+Shift+X");
    }
}
