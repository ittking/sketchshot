use arboard::{Clipboard, ImageData};
use image::RgbaImage;
use std::borrow::Cow;
use std::path::{Path, PathBuf};
use std::time::{SystemTime, UNIX_EPOCH};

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

pub fn save_rgba_to_dir(dir: &Path, img: &RgbaImage) -> Result<String, String> {
    let path = unique_screenshot_path(dir)?;

    img.save(&path)
        .map_err(|e| format!("Failed to save PNG to {}: {e}", path.display()))?;

    Ok(path.to_string_lossy().to_string())
}

pub fn write_png_bytes_to_clipboard(png_bytes: &[u8]) -> Result<(), String> {
    let decoded = image::load_from_memory(png_bytes)
        .map_err(|e| format!("Failed to decode annotated PNG bytes: {e}"))?;
    let rgba = decoded.to_rgba8();
    write_rgba_to_clipboard(&rgba)
}

pub fn save_png_bytes_to_dir(dir: &Path, png_bytes: &[u8]) -> Result<String, String> {
    let path = unique_screenshot_path(dir)?;

    std::fs::write(&path, png_bytes)
        .map_err(|e| format!("Failed to save annotated PNG to {}: {e}", path.display()))?;

    Ok(path.to_string_lossy().to_string())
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
