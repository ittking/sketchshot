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

#[cfg(target_os = "windows")]
mod windows_ocr {
    use super::OcrBlock;
    use image::RgbaImage;
    use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapPixelFormat, SoftwareBitmap};
    use windows::Media::Ocr::OcrEngine;
    use windows::Security::Cryptography::CryptographicBuffer;

    pub fn recognize(img: &RgbaImage) -> Result<Vec<OcrBlock>, String> {
        let width = img.width();
        let height = img.height();
        if width == 0 || height == 0 {
            return Ok(Vec::new());
        }

        // Convert RGBA8 -> BGRA8 for universal Windows 10/11 OcrEngine compatibility
        let raw = img.as_raw();
        let mut bgra = Vec::with_capacity(raw.len());
        for px in raw.chunks_exact(4) {
            bgra.push(px[2]);
            bgra.push(px[1]);
            bgra.push(px[0]);
            bgra.push(px[3]);
        }

        let buffer = CryptographicBuffer::CreateFromByteArray(&bgra)
            .map_err(|e| format!("Failed to create WinRT pixel buffer: {e}"))?;
        let bitmap = SoftwareBitmap::CreateCopyWithAlphaFromBuffer(
            &buffer,
            BitmapPixelFormat::Bgra8,
            width as i32,
            height as i32,
            BitmapAlphaMode::Premultiplied,
        )
        .map_err(|e| format!("Failed to create SoftwareBitmap: {e}"))?;

        let engine = match OcrEngine::TryCreateFromUserProfileLanguages() {
            Ok(e) => e,
            Err(_) => {
                let langs = OcrEngine::AvailableRecognizerLanguages()
                    .map_err(|e| format!("No Windows OCR language packs available: {e}"))?;
                let first_lang = langs
                    .GetAt(0)
                    .map_err(|e| format!("No Windows OCR language installed: {e}"))?;
                OcrEngine::TryCreateFromLanguage(&first_lang)
                    .map_err(|e| format!("Failed to initialize Windows OcrEngine: {e}"))?
            }
        };

        let ocr_result = engine
            .RecognizeAsync(&bitmap)
            .map_err(|e| format!("Windows OCR RecognizeAsync failed: {e}"))?
            .join()
            .map_err(|e| format!("Windows OCR failed: {e}"))?;

        let lines = ocr_result
            .Lines()
            .map_err(|e| format!("Failed to read Windows OCR lines: {e}"))?;

        let w_f = width as f64;
        let h_f = height as f64;
        let mut blocks = Vec::new();

        for line in lines {
            let text = line
                .Text()
                .map(|s| s.to_string())
                .unwrap_or_default();
            let trimmed = text.trim();
            if trimmed.is_empty() {
                continue;
            }

            let Ok(words) = line.Words() else {
                continue;
            };

            let mut min_x = f64::INFINITY;
            let mut min_y = f64::INFINITY;
            let mut max_x = f64::NEG_INFINITY;
            let mut max_y = f64::NEG_INFINITY;

            for word in words {
                if let Ok(rect) = word.BoundingRect() {
                    let x1 = rect.X as f64;
                    let y1 = rect.Y as f64;
                    let x2 = x1 + rect.Width as f64;
                    let y2 = y1 + rect.Height as f64;
                    if x1 < min_x {
                        min_x = x1;
                    }
                    if y1 < min_y {
                        min_y = y1;
                    }
                    if x2 > max_x {
                        max_x = x2;
                    }
                    if y2 > max_y {
                        max_y = y2;
                    }
                }
            }

            if !min_x.is_finite() || max_x <= min_x || max_y <= min_y {
                continue;
            }

            blocks.push(OcrBlock {
                text: trimmed.to_string(),
                x: (min_x / w_f).clamp(0.0, 1.0),
                y: (min_y / h_f).clamp(0.0, 1.0),
                width: ((max_x - min_x) / w_f).clamp(0.0, 1.0),
                height: ((max_y - min_y) / h_f).clamp(0.0, 1.0),
            });
        }

        Ok(blocks)
    }
}

/// Cross-platform OCR entry point:
/// - macOS: native Apple Vision Framework (offline, zero extra bundle size)
/// - Windows: native WinRT Windows.Media.Ocr (offline, zero extra bundle size)
pub fn recognize_text_blocks(img: &RgbaImage) -> Result<Vec<OcrBlock>, String> {
    #[cfg(target_os = "macos")]
    {
        macos::recognize(img)
    }

    #[cfg(target_os = "windows")]
    {
        windows_ocr::recognize(img)
    }

    #[cfg(not(any(target_os = "macos", target_os = "windows")))]
    {
        let _ = img;
        Err("Native OCR is not supported on this platform yet".to_string())
    }
}
