use arboard::{Clipboard, ImageData};
use image::RgbaImage;
use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};
use tauri::{AppHandle, Manager};

pub fn write_text_to_clipboard(text: &str) -> Result<(), String> {
    let mut clipboard =
        Clipboard::new().map_err(|e| format!("Failed to access system clipboard: {e}"))?;
    clipboard
        .set_text(text.to_string())
        .map_err(|e| format!("Failed to write text to clipboard: {e}"))
}

pub fn write_rgba_to_clipboard(img: &RgbaImage) -> Result<(), String> {
    let mut clipboard =
        Clipboard::new().map_err(|e| format!("Failed to access system clipboard: {e}"))?;

    let image_data = ImageData {
        width: img.width() as usize,
        height: img.height() as usize,
        bytes: Cow::Borrowed(img.as_raw()),
    };

    clipboard
        .set_image(image_data)
        .map_err(|e| format!("Failed to write image to clipboard: {e}"))
}

pub fn default_screenshot_filename() -> String {
    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    format!("SketchShot_{}_{:03}.png", dur.as_secs(), dur.subsec_millis())
}

pub async fn pick_save_png_path(app: &AppHandle) -> Result<Option<PathBuf>, String> {
    let default_name = default_screenshot_filename();

    #[cfg(target_os = "macos")]
    {
        let _ = app.run_on_main_thread(|| {
            use objc2_app_kit::{NSApplicationActivationOptions, NSRunningApplication};
            let current_app = NSRunningApplication::currentApplication();
            #[allow(deprecated)]
            current_app.activateWithOptions(
                NSApplicationActivationOptions::ActivateIgnoringOtherApps,
            );
        });
    }

    let mut dialog = rfd::AsyncFileDialog::new()
        .set_file_name(&default_name)
        .add_filter("PNG Image", &["png"]);

    if let Ok(desktop) = app.path().desktop_dir() {
        dialog = dialog.set_directory(desktop);
    }

    let Some(file_handle) = dialog.save_file().await else {
        return Ok(None);
    };

    let mut path = file_handle.path().to_path_buf();
    if path.extension().is_none() {
        path.set_extension("png");
    }
    Ok(Some(path))
}

#[cfg_attr(not(test), allow(dead_code))]
fn unique_screenshot_path(dir: &Path) -> Result<PathBuf, String> {
    std::fs::create_dir_all(dir)
        .map_err(|e| format!("Failed to prepare save directory {}: {e}", dir.display()))?;

    let dur = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default();
    let secs = dur.as_secs();
    let millis = dur.subsec_millis();
    let base = format!("SketchShot_{secs}_{millis:03}");

    let mut candidate = dir.join(format!("{base}.png"));
    let mut suffix = 1u32;
    while candidate.exists() {
        candidate = dir.join(format!("{base}_{suffix}.png"));
        suffix += 1;
    }
    Ok(candidate)
}

pub fn save_rgba_to_path(path: &Path, img: &RgbaImage) -> Result<String, String> {
    img.save(path)
        .map_err(|e| format!("Failed to save PNG to {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().to_string())
}

pub fn write_png_bytes_to_clipboard(png_bytes: &[u8]) -> Result<(), String> {
    let decoded = image::load_from_memory(png_bytes)
        .map_err(|e| format!("Failed to decode annotated PNG bytes: {e}"))?;
    let rgba = decoded.to_rgba8();
    write_rgba_to_clipboard(&rgba)
}

pub fn save_png_bytes_to_path(path: &Path, png_bytes: &[u8]) -> Result<String, String> {
    std::fs::write(path, png_bytes)
        .map_err(|e| format!("Failed to save PNG to {}: {e}", path.display()))?;
    Ok(path.to_string_lossy().to_string())
}

#[cfg(test)]
pub fn save_png_bytes_to_dir(dir: &Path, png_bytes: &[u8]) -> Result<String, String> {
    let path = unique_screenshot_path(dir)?;
    save_png_bytes_to_path(&path, png_bytes)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn save_png_bytes_avoids_overwriting_and_preserves_content() {
        let dir = std::env::temp_dir().join(format!(
            "sketchshot-test-{}",
            std::process::id()
        ));
        let _ = std::fs::remove_dir_all(&dir);

        let payload_a = b"fake-png-a";
        let payload_b = b"fake-png-b";

        let path_a = save_png_bytes_to_dir(&dir, payload_a).expect("first save");
        let path_b = save_png_bytes_to_dir(&dir, payload_b).expect("second save");

        assert_ne!(path_a, path_b);
        assert_eq!(std::fs::read(&path_a).unwrap(), payload_a);
        assert_eq!(std::fs::read(&path_b).unwrap(), payload_b);

        let _ = std::fs::remove_dir_all(&dir);
    }
}
