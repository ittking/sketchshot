use image::RgbaImage;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OcrBlock {
    pub text: String,
    /// Normalized coordinates (0.0..=1.0) from top-left of the image
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[cfg(target_os = "macos")]
mod macos {
    use super::OcrBlock;
    use image::RgbaImage;
    use std::ffi::{c_char, CStr};

    unsafe extern "C" {
        fn sketchshot_macos_ocr_rgba(rgba_data: *const u8, width: u32, height: u32) -> *mut c_char;
        fn sketchshot_free_string(ptr: *mut c_char);
    }

    pub fn recognize(img: &RgbaImage) -> Result<Vec<OcrBlock>, String> {
        let ptr = unsafe { sketchshot_macos_ocr_rgba(img.as_raw().as_ptr(), img.width(), img.height()) };
        if ptr.is_null() {
            return Err("macOS Vision OCR returned null".to_string());
        }
        let json_str = unsafe {
            let s = CStr::from_ptr(ptr).to_string_lossy().into_owned();
            sketchshot_free_string(ptr);
            s
        };
        serde_json::from_str::<Vec<OcrBlock>>(&json_str)
            .map_err(|e| format!("Failed to parse Vision OCR JSON: {e}"))
    }
}

/// Cross-platform OCR entry point:
/// - macOS: native Apple Vision Framework (offline, zero extra bundle size)
/// - Windows: WinRT Windows.Media.Ocr (scaffolded for Windows builds)
pub fn recognize_text_blocks(img: &RgbaImage) -> Result<Vec<OcrBlock>, String> {
    #[cfg(target_os = "macos")]
    {
        macos::recognize(img)
    }

    #[cfg(target_os = "windows")]
    {
        let _ = img;
        Err("Windows WinRT OCR integration is scheduled for the Windows target build".to_string())
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = img;
        Err("Native OCR is not supported on this platform yet".to_string())
    }
}
