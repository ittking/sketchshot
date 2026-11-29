use arboard::{Clipboard, ImageData};
use image::RgbaImage;
use std::borrow::Cow;
use std::path::PathBuf;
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

fn resolve_desktop_dir() -> Result<PathBuf, String> {
    let home = std::env::var("HOME")
        .or_else(|_| std::env::var("USERPROFILE"))
        .map_err(|_| "Cannot resolve user home directory".to_string())?;
    let mut path = PathBuf::from(home);
    path.push("Desktop");
    Ok(path)
}

pub fn save_rgba_to_desktop(img: &RgbaImage) -> Result<String, String> {
    let mut path = resolve_desktop_dir()?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    path.push(format!("SketchShot_{ts}.png"));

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

pub fn save_png_bytes_to_desktop(png_bytes: &[u8]) -> Result<String, String> {
    let mut path = resolve_desktop_dir()?;

    let ts = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    path.push(format!("SketchShot_{ts}.png"));

    std::fs::write(&path, png_bytes)
        .map_err(|e| format!("Failed to save annotated PNG to {}: {e}", path.display()))?;

    Ok(path.to_string_lossy().to_string())
}
