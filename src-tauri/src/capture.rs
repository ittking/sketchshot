use image::RgbaImage;
use serde::Serialize;
use std::collections::HashSet;
use std::sync::{Arc, Mutex};
use std::time::Instant;
use xcap::Monitor;

use crate::window_snap::{list_visible_windows, windows_for_monitor, DesktopWindow, WindowRect};

#[derive(Debug, Clone, Copy)]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub struct ScreenFrame {
    pub origin_x: f64,
    pub origin_y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Copy)]
pub struct ScreenTarget {
    pub screen_index: usize,
    pub cg_center_x: i32,
    pub cg_center_y: i32,
    pub frame: ScreenFrame,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptureMeta {
    pub seq: u64,
    pub mode: String,
    pub screen_index: usize,
    pub is_active: bool,
    pub width: u32,
    pub height: u32,
    pub logical_width: f64,
    pub logical_height: f64,
    pub monitor_x: i32,
    pub monitor_y: i32,
    pub scale_factor: f64,
}

pub struct ScreenCapture {
    pub meta: CaptureMeta,
    #[cfg_attr(not(target_os = "macos"), allow(dead_code))]
    pub screen_frame: Option<ScreenFrame>,
    #[cfg(target_os = "macos")]
    pub display_id: Option<u32>,
    pub bmp_bytes: Vec<u8>,
    pub rgba_image: RgbaImage,
    /// Visible windows on this screen at capture time (front-to-back), used for window snapping.
    pub windows: Vec<WindowRect>,
}

pub struct CaptureData {
    pub captures: Vec<Arc<ScreenCapture>>,
    pub active_screen: usize,
    pub selection_locked: bool,
    pub is_capturing: bool,
    pub mode: String,
    pub seq: u64,
    pub ready_screens: HashSet<usize>,
    pub revealed: bool,
    pub cleanup_task: Option<tauri::async_runtime::JoinHandle<()>>,
    pub last_trigger: Option<Instant>,
}

impl CaptureData {
    pub fn can_reclaim_overlays(&self, seq: u64) -> bool {
        self.seq == seq && !self.is_capturing && self.captures.is_empty()
    }
}

pub struct CaptureState(pub Mutex<CaptureData>);

impl Default for CaptureState {
    fn default() -> Self {
        Self(Mutex::new(CaptureData {
            captures: Vec::new(),
            active_screen: 0,
            selection_locked: false,
            is_capturing: false,
            mode: "capture".to_string(),
            seq: 0,
            ready_screens: HashSet::new(),
            revealed: false,
            cleanup_task: None,
            last_trigger: None,
        }))
    }
}

/// Ultra-fast lossless 32-bit top-down BGRA BMP encoder (~3-5ms for Retina displays,
/// ~30x faster than PNG encoding and natively decoded by WKWebView in <5ms).
fn encode_fast_bmp(rgba: &RgbaImage) -> Vec<u8> {
    let width = rgba.width();
    let height = rgba.height();
    let raw = rgba.as_raw();
    let pixel_bytes = raw.len();
    let file_size = 54 + pixel_bytes;

    let mut out = Vec::with_capacity(file_size);

    // BITMAPFILEHEADER (14 bytes)
    out.extend_from_slice(b"BM");
    out.extend_from_slice(&(file_size as u32).to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&54u32.to_le_bytes());

    // BITMAPINFOHEADER (40 bytes) — negative height means top-down rows (no vertical flip)
    out.extend_from_slice(&40u32.to_le_bytes());
    out.extend_from_slice(&(width as i32).to_le_bytes());
    out.extend_from_slice(&(-(height as i32)).to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes()); // planes
    out.extend_from_slice(&32u16.to_le_bytes()); // bpp (BGRA)
    out.extend_from_slice(&0u32.to_le_bytes()); // BI_RGB
    out.extend_from_slice(&(pixel_bytes as u32).to_le_bytes());
    out.extend_from_slice(&2835i32.to_le_bytes()); // X ppm
    out.extend_from_slice(&2835i32.to_le_bytes()); // Y ppm
    out.extend_from_slice(&0u32.to_le_bytes());
    out.extend_from_slice(&0u32.to_le_bytes());

    // Swizzle RGBA -> BGRA
    for px in raw.chunks_exact(4) {
        out.push(px[2]);
        out.push(px[1]);
        out.push(px[0]);
        out.push(px[3]);
    }

    out
}

fn capture_one_target(
    target: ScreenTarget,
    next_seq: u64,
    mode: &str,
    active_screen: usize,
) -> Result<ScreenCapture, String> {
    let monitor = Monitor::from_point(target.cg_center_x, target.cg_center_y)
        .map_err(|e| format!("Failed to locate monitor #{}: {e}", target.screen_index))?;

    let captured = monitor.capture_image().map_err(|e| {
        format!(
            "Failed to capture monitor #{} (check macOS Screen Recording permission): {e}",
            target.screen_index
        )
    })?;

    let width = captured.width();
    let height = captured.height();
    let rgba_image = RgbaImage::from_raw(width, height, captured.into_raw())
        .ok_or_else(|| "Failed to construct RGBA image buffer".to_string())?;
    let bmp_bytes = encode_fast_bmp(&rgba_image);

    let scale_factor = monitor.scale_factor().unwrap_or(1.0) as f64;
    let monitor_x = monitor.x().unwrap_or(0);
    let monitor_y = monitor.y().unwrap_or(0);

    let meta = CaptureMeta {
        seq: next_seq,
        mode: mode.to_string(),
        screen_index: target.screen_index,
        is_active: target.screen_index == active_screen,
        width,
        height,
        logical_width: target.frame.width,
        logical_height: target.frame.height,
        monitor_x,
        monitor_y,
        scale_factor,
    };

    Ok(ScreenCapture {
        meta,
        screen_frame: Some(target.frame),
        #[cfg(target_os = "macos")]
        display_id: monitor.id().ok(),
        bmp_bytes,
        rgba_image,
        windows: Vec::new(),
    })
}

/// Rects of the given desktop windows relative to one captured monitor (logical pixels).
fn windows_for_capture(windows: &[DesktopWindow], meta: &CaptureMeta) -> Vec<WindowRect> {
    // CoreGraphics reports window bounds in points on macOS; elsewhere they're physical pixels.
    let units_per_logical_px = if cfg!(target_os = "macos") {
        1.0
    } else {
        meta.scale_factor
    };
    windows_for_monitor(
        windows,
        meta.monitor_x as f64,
        meta.monitor_y as f64,
        meta.logical_width,
        meta.logical_height,
        units_per_logical_px,
    )
}

pub fn capture_all_screens(
    state: &CaptureState,
    targets: &[ScreenTarget],
    active_screen: usize,
    mode: &str,
) -> Result<Vec<CaptureMeta>, String> {
    let next_seq = {
        let mut data = state
            .0
            .lock()
            .map_err(|_| "Failed to lock capture state".to_string())?;
        data.seq += 1;
        data.seq
    };

    let mut new_captures: Vec<ScreenCapture> = if !targets.is_empty() {
        // Capture & encode all connected monitors in parallel
        std::thread::scope(|s| {
            let handles: Vec<_> = targets
                .iter()
                .copied()
                .map(|t| s.spawn(move || capture_one_target(t, next_seq, mode, active_screen)))
                .collect();

            let mut results = Vec::with_capacity(handles.len());
            for h in handles {
                let cap = h
                    .join()
                    .map_err(|_| "Monitor capture worker thread panicked".to_string())??;
                results.push(cap);
            }
            Ok::<_, String>(results)
        })?
    } else {
        let monitors = Monitor::all().map_err(|e| format!("Failed to list monitors: {e}"))?;
        if monitors.is_empty() {
            return Err("No monitors found".to_string());
        }
        let mut results = Vec::with_capacity(monitors.len());
        for (idx, monitor) in monitors.into_iter().enumerate() {
            let captured = monitor
                .capture_image()
                .map_err(|e| format!("Failed to capture monitor #{idx}: {e}"))?;
            let width = captured.width();
            let height = captured.height();
            let rgba_image = RgbaImage::from_raw(width, height, captured.into_raw())
                .ok_or_else(|| "Failed to construct RGBA image buffer".to_string())?;
            let bmp_bytes = encode_fast_bmp(&rgba_image);

            let scale_factor = monitor.scale_factor().unwrap_or(1.0) as f64;
            let monitor_x = monitor.x().unwrap_or(0);
            let monitor_y = monitor.y().unwrap_or(0);
            let logical_width = (width as f64) / scale_factor;
            let logical_height = (height as f64) / scale_factor;

            let meta = CaptureMeta {
                seq: next_seq,
                mode: mode.to_string(),
                screen_index: idx,
                is_active: idx == active_screen,
                width,
                height,
                logical_width,
                logical_height,
                monitor_x,
                monitor_y,
                scale_factor,
            };

            results.push(ScreenCapture {
                meta,
                screen_frame: None,
                #[cfg(target_os = "macos")]
                display_id: None,
                bmp_bytes,
                rgba_image,
                windows: Vec::new(),
            });
        }
        results
    };

    // Snapshot the visible windows once so the overlay can snap selections to them.
    // The overlays are hidden at this point and our own windows are filtered out anyway.
    if mode == "capture" {
        let desktop_windows = list_visible_windows();
        if !desktop_windows.is_empty() {
            for capture in &mut new_captures {
                capture.windows = windows_for_capture(&desktop_windows, &capture.meta);
            }
        }
    }

    new_captures.sort_by_key(|c| c.meta.screen_index);
    let metas: Vec<CaptureMeta> = new_captures.iter().map(|c| c.meta.clone()).collect();

    let mut data = state
        .0
        .lock()
        .map_err(|_| "Failed to lock capture state".to_string())?;
    data.captures = new_captures.into_iter().map(Arc::new).collect();
    data.active_screen = active_screen.min(metas.len().saturating_sub(1));
    data.selection_locked = false;
    data.is_capturing = true;
    data.mode = mode.to_string();
    data.ready_screens.clear();
    data.revealed = false;

    Ok(metas)
}

pub fn crop_rgba_region(
    state: &CaptureState,
    screen_index: usize,
    logical_x: f64,
    logical_y: f64,
    logical_w: f64,
    logical_h: f64,
) -> Result<RgbaImage, String> {
    let data = state
        .0
        .lock()
        .map_err(|_| "Failed to lock capture state".to_string())?;

    let cap = data
        .captures
        .get(screen_index)
        .ok_or_else(|| format!("No active screenshot for monitor #{screen_index}"))?;

    Ok(cap.crop(logical_x, logical_y, logical_w, logical_h))
}

impl ScreenCapture {
    pub fn crop(&self, logical_x: f64, logical_y: f64, logical_w: f64, logical_h: f64) -> RgbaImage {
        let rgba = &self.rgba_image;
        let meta = &self.meta;

        let img_w = rgba.width();
        let img_h = rgba.height();
        let scale_x = (img_w as f64) / meta.logical_width.max(1.0);
        let scale_y = (img_h as f64) / meta.logical_height.max(1.0);

        let px = (logical_x * scale_x)
            .round()
            .clamp(0.0, (img_w.saturating_sub(1)) as f64) as u32;
        let py = (logical_y * scale_y)
            .round()
            .clamp(0.0, (img_h.saturating_sub(1)) as f64) as u32;
        let pw = (logical_w * scale_x).round().max(1.0) as u32;
        let ph = (logical_h * scale_y).round().max(1.0) as u32;

        let clamped_w = pw.min(img_w.saturating_sub(px)).max(1);
        let clamped_h = ph.min(img_h.saturating_sub(py)).max(1);

        image::imageops::crop_imm(rgba, px, py, clamped_w, clamped_h).to_image()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use image::Rgba;

    #[test]
    fn encode_fast_bmp_header_and_bgra_swizzle() {
        let mut img = RgbaImage::new(2, 1);
        img.put_pixel(0, 0, Rgba([10, 20, 30, 255]));
        img.put_pixel(1, 0, Rgba([100, 150, 200, 128]));

        let bmp = encode_fast_bmp(&img);
        assert_eq!(&bmp[0..2], b"BM");
        assert_eq!(bmp.len(), 54 + 8);
        assert_eq!(u32::from_le_bytes(bmp[10..14].try_into().unwrap()), 54);
        assert_eq!(i32::from_le_bytes(bmp[18..22].try_into().unwrap()), 2);
        // Negative height indicates top-down scanlines
        assert_eq!(i32::from_le_bytes(bmp[22..26].try_into().unwrap()), -1);
        assert_eq!(u16::from_le_bytes(bmp[28..30].try_into().unwrap()), 32);
        // Pixel 0: RGBA(10, 20, 30, 255) -> BGRA(30, 20, 10, 255)
        assert_eq!(&bmp[54..58], &[30, 20, 10, 255]);
        // Pixel 1: RGBA(100, 150, 200, 128) -> BGRA(200, 150, 100, 128)
        assert_eq!(&bmp[58..62], &[200, 150, 100, 128]);
    }

    fn sample_capture() -> ScreenCapture {
        let mut rgba = RgbaImage::from_pixel(200, 100, Rgba([0, 0, 0, 255]));
        rgba.put_pixel(20, 10, Rgba([255, 0, 0, 255]));

        ScreenCapture {
            meta: CaptureMeta {
                seq: 1,
                mode: "capture".into(),
                screen_index: 0,
                is_active: true,
                width: 200,
                height: 100,
                logical_width: 100.0,
                logical_height: 50.0,
                monitor_x: 0,
                monitor_y: 0,
                scale_factor: 2.0,
            },
            screen_frame: None,
            #[cfg(target_os = "macos")]
            display_id: None,
            bmp_bytes: Vec::new(),
            rgba_image: rgba,
            windows: Vec::new(),
        }
    }

    #[test]
    fn reclaim_only_finished_overlays_from_the_same_session() {
        let mut data = CaptureState::default().0.into_inner().unwrap();
        assert!(data.can_reclaim_overlays(0));
        data.seq = 1;
        data.is_capturing = true;
        assert!(!data.can_reclaim_overlays(1));
        data.captures.push(Arc::new(sample_capture()));
        data.is_capturing = false; // Dismissed while copying, still restorable.
        assert!(!data.can_reclaim_overlays(1));
        data.captures.clear();
        assert!(!data.can_reclaim_overlays(0));
        assert!(data.can_reclaim_overlays(1));
    }

    #[test]
    fn crop_scales_retina_coordinates_and_clamps_bounds() {
        let capture = sample_capture();
        // Logical (10, 5, 20, 10) maps to physical (20, 10, 40, 20)
        let cropped = capture.crop(10.0, 5.0, 20.0, 10.0);
        assert_eq!(cropped.width(), 40);
        assert_eq!(cropped.height(), 20);
        assert_eq!(*cropped.get_pixel(0, 0), Rgba([255, 0, 0, 255]));

        // Out-of-bounds crop clamps cleanly without panicking
        let clamped = capture.crop(95.0, 45.0, 50.0, 50.0);
        assert_eq!(clamped.width(), 10);
        assert_eq!(clamped.height(), 10);
    }
}
