//! Enumerates visible top-level windows so the capture overlay can snap a selection
//! to the window under the cursor (like WeChat / QQ screenshots).
//!
//! Only macOS has a real implementation for now; other platforms return an empty list,
//! which simply disables window snapping and keeps free-form dragging working.

use serde::Serialize;

/// Windows smaller than this (in logical pixels, after clipping to the screen) are ignored.
const MIN_WINDOW_SIZE: f64 = 16.0;

/// A top-level window in global desktop coordinates (top-left origin), front-to-back order.
#[derive(Debug, Clone)]
#[cfg_attr(not(target_os = "macos"), allow(dead_code))]
pub struct DesktopWindow {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub title: String,
    pub app_name: String,
}

/// A window rectangle relative to one screen's top-left corner, in logical (CSS) pixels.
#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct WindowRect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub title: String,
    pub app_name: String,
}

/// Lists normal, visible application windows from the front-most to the back-most one.
/// Windows owned by this process (our own overlays) are excluded.
pub fn list_visible_windows() -> Vec<DesktopWindow> {
    #[cfg(target_os = "macos")]
    {
        macos::list()
    }
    #[cfg(not(target_os = "macos"))]
    {
        Vec::new()
    }
}

/// Converts desktop windows into rects relative to one monitor, clipped to its bounds.
///
/// `units_per_logical_px` is how many desktop-coordinate units make one logical pixel:
/// 1.0 on macOS (CoreGraphics already reports points), the monitor scale factor where
/// desktop coordinates are physical pixels. The input order (z-order) is preserved.
pub fn windows_for_monitor(
    windows: &[DesktopWindow],
    monitor_x: f64,
    monitor_y: f64,
    logical_width: f64,
    logical_height: f64,
    units_per_logical_px: f64,
) -> Vec<WindowRect> {
    let unit = if units_per_logical_px > 0.0 {
        units_per_logical_px
    } else {
        1.0
    };

    windows
        .iter()
        .filter_map(|w| {
            let left = ((w.x - monitor_x) / unit).max(0.0);
            let top = ((w.y - monitor_y) / unit).max(0.0);
            let right = ((w.x - monitor_x + w.width) / unit).min(logical_width);
            let bottom = ((w.y - monitor_y + w.height) / unit).min(logical_height);

            let width = right - left;
            let height = bottom - top;
            if width < MIN_WINDOW_SIZE || height < MIN_WINDOW_SIZE {
                return None;
            }

            Some(WindowRect {
                x: left,
                y: top,
                width,
                height,
                title: w.title.clone(),
                app_name: w.app_name.clone(),
            })
        })
        .collect()
}

#[cfg(target_os = "macos")]
mod macos {
    use super::DesktopWindow;
    use objc2_core_foundation::{CFDictionary, CFNumber, CFNumberType, CFString, CGRect};
    use objc2_core_graphics::{
        CGRectMakeWithDictionaryRepresentation, CGWindowListCopyWindowInfo, CGWindowListOption,
    };
    use std::ffi::c_void;

    /// Window layer 0 is where regular app windows live; the menu bar, Dock, status items,
    /// popup menus and tooltips all sit on other layers.
    const NORMAL_WINDOW_LAYER: i32 = 0;

    fn dict_value(dict: &CFDictionary, key: &str) -> Option<*const c_void> {
        let key = CFString::from_str(key);
        let key_ref: *const CFString = &*key;
        let value = unsafe { dict.value(key_ref.cast()) };
        (!value.is_null()).then_some(value)
    }

    fn dict_i32(dict: &CFDictionary, key: &str) -> Option<i32> {
        let number = dict_value(dict, key)? as *const CFNumber;
        let mut out: i32 = 0;
        let ok = unsafe { (*number).value(CFNumberType::IntType, (&mut out as *mut i32).cast()) };
        ok.then_some(out)
    }

    fn dict_f64(dict: &CFDictionary, key: &str) -> Option<f64> {
        let number = dict_value(dict, key)? as *const CFNumber;
        let mut out: f64 = 0.0;
        let ok =
            unsafe { (*number).value(CFNumberType::Float64Type, (&mut out as *mut f64).cast()) };
        ok.then_some(out)
    }

    fn dict_string(dict: &CFDictionary, key: &str) -> Option<String> {
        let string = dict_value(dict, key)? as *const CFString;
        Some(unsafe { (*string).to_string() })
    }

    fn dict_bounds(dict: &CFDictionary) -> Option<CGRect> {
        let bounds = dict_value(dict, "kCGWindowBounds")? as *const CFDictionary;
        let mut rect = CGRect::default();
        let ok = unsafe { CGRectMakeWithDictionaryRepresentation(Some(&*bounds), &mut rect) };
        ok.then_some(rect)
    }

    pub fn list() -> Vec<DesktopWindow> {
        let own_pid = std::process::id() as i32;

        // Returned front-to-back, which is exactly the hit-test order we need.
        let Some(array) = CGWindowListCopyWindowInfo(
            CGWindowListOption::OptionOnScreenOnly | CGWindowListOption::ExcludeDesktopElements,
            0,
        ) else {
            return Vec::new();
        };

        let mut windows = Vec::new();
        for i in 0..array.count() {
            let dict_ptr = unsafe { array.value_at_index(i) } as *const CFDictionary;
            if dict_ptr.is_null() {
                continue;
            }
            let dict = unsafe { &*dict_ptr };

            if dict_i32(dict, "kCGWindowLayer") != Some(NORMAL_WINDOW_LAYER) {
                continue;
            }
            if dict_i32(dict, "kCGWindowOwnerPID") == Some(own_pid) {
                continue;
            }
            if dict_f64(dict, "kCGWindowAlpha").is_some_and(|alpha| alpha < 0.01) {
                continue;
            }
            let Some(rect) = dict_bounds(dict) else {
                continue;
            };

            windows.push(DesktopWindow {
                x: rect.origin.x,
                y: rect.origin.y,
                width: rect.size.width,
                height: rect.size.height,
                // Titles are empty unless Screen Recording permission is granted; that's fine.
                title: dict_string(dict, "kCGWindowName").unwrap_or_default(),
                app_name: dict_string(dict, "kCGWindowOwnerName").unwrap_or_default(),
            });
        }
        windows
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn win(x: f64, y: f64, w: f64, h: f64, name: &str) -> DesktopWindow {
        DesktopWindow {
            x,
            y,
            width: w,
            height: h,
            title: name.into(),
            app_name: String::new(),
        }
    }

    #[test]
    fn windows_are_made_relative_to_the_monitor_and_keep_z_order() {
        // Second monitor sits to the right of a 1000x800 primary one.
        let windows = vec![
            win(1100.0, 50.0, 300.0, 200.0, "front"),
            win(900.0, 0.0, 400.0, 400.0, "back"),
        ];
        let rects = windows_for_monitor(&windows, 1000.0, 0.0, 1000.0, 800.0, 1.0);
        assert_eq!(rects.len(), 2);
        assert_eq!(rects[0].title, "front");
        assert_eq!((rects[0].x, rects[0].y), (100.0, 50.0));
        // The "back" window starts left of this monitor, so it is clipped at x = 0.
        assert_eq!(rects[1].title, "back");
        assert_eq!((rects[1].x, rects[1].width), (0.0, 300.0));
    }

    #[test]
    fn windows_outside_or_tiny_are_dropped() {
        let windows = vec![
            win(5000.0, 0.0, 300.0, 300.0, "off-screen"),
            win(10.0, 10.0, 4.0, 300.0, "sliver"),
            win(10.0, 10.0, 300.0, 300.0, "ok"),
        ];
        let rects = windows_for_monitor(&windows, 0.0, 0.0, 1000.0, 800.0, 1.0);
        assert_eq!(rects.len(), 1);
        assert_eq!(rects[0].title, "ok");
    }

    #[test]
    fn physical_pixel_coordinates_are_divided_by_the_scale_factor() {
        let windows = vec![win(200.0, 100.0, 400.0, 300.0, "hidpi")];
        let rects = windows_for_monitor(&windows, 0.0, 0.0, 1000.0, 800.0, 2.0);
        assert_eq!(rects.len(), 1);
        assert_eq!(
            (rects[0].x, rects[0].y, rects[0].width, rects[0].height),
            (100.0, 50.0, 200.0, 150.0)
        );
    }
}
