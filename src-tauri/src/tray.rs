use crate::settings::{AppSettings, format_shortcut_badge};
use tauri::{
    App, AppHandle,
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
};

pub const TRAY_ID: &str = "sketchshot-tray";

pub fn build_tray_menu(
    app: &AppHandle,
    settings: &AppSettings,
) -> Result<Menu<tauri::Wry>, String> {
    let badge = format_shortcut_badge(&settings.capture_shortcut);
    let laser_badge = format_shortcut_badge(&settings.laser_shortcut);
    let is_zh = settings.language == "zh-CN";

    let capture_label = if is_zh {
        format!("开始截图 ({badge})")
    } else {
        format!("Capture Screenshot ({badge})")
    };
    let laser_label = if is_zh {
        format!("激光笔演示 ({laser_badge})")
    } else {
        format!("Laser Pointer ({laser_badge})")
    };
    let settings_label = if is_zh {
        "偏好设置..."
    } else {
        "Preferences..."
    };
    let check_updates_label = if is_zh {
        "检查更新..."
    } else {
        "Check for Updates..."
    };
    let quit_label = if is_zh {
        "退出 SketchShot"
    } else {
        "Quit SketchShot"
    };

    let capture_item = MenuItem::with_id(app, "capture", capture_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let laser_item = MenuItem::with_id(app, "laser", laser_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let settings_item = MenuItem::with_id(app, "settings", settings_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;
    let check_updates_item = MenuItem::with_id(
        app,
        "check_updates",
        check_updates_label,
        true,
        None::<&str>,
    )
    .map_err(|e| e.to_string())?;
    let quit_item = MenuItem::with_id(app, "quit", quit_label, true, None::<&str>)
        .map_err(|e| e.to_string())?;

    let mut items: Vec<&dyn tauri::menu::IsMenuItem<tauri::Wry>> = vec![&capture_item, &laser_item];
    #[cfg(target_os = "macos")]
    let stop_item;
    #[cfg(target_os = "macos")]
    if crate::recording::stop_available(app) {
        let label = if is_zh {
            "停止录屏"
        } else {
            "Stop Recording"
        };
        stop_item = MenuItem::with_id(app, "stop_recording", label, true, None::<&str>)
            .map_err(|e| e.to_string())?;
        items.push(&stop_item);
    }
    items.extend(
        [&settings_item, &check_updates_item, &quit_item]
            .map(|item| item as &dyn tauri::menu::IsMenuItem<tauri::Wry>),
    );
    Menu::with_items(app, &items).map_err(|e| e.to_string())
}

pub fn refresh_tray_menu(app: &AppHandle, settings: &AppSettings) {
    if let Some(tray) = app.tray_by_id(TRAY_ID) {
        if let Ok(menu) = build_tray_menu(app, settings) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

pub fn setup_tray(
    app: &App,
    settings: &AppSettings,
    on_capture: impl Fn(&AppHandle, &'static str) + Send + Sync + 'static,
    on_open_settings: impl Fn(&AppHandle, bool) + Send + Sync + 'static,
) -> Result<(), Box<dyn std::error::Error>> {
    let menu = build_tray_menu(app.handle(), settings)
        .map_err(|e| std::io::Error::new(std::io::ErrorKind::Other, e))?;

    let mut tray_builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .tooltip("SketchShot")
        .on_menu_event(move |app, event| match event.id.as_ref() {
            "capture" => on_capture(app, "capture"),
            "laser" => on_capture(app, "laser"),
            "settings" => on_open_settings(app, false),
            "check_updates" => on_open_settings(app, true),
            #[cfg(target_os = "macos")]
            "stop_recording" => crate::recording::stop_from_tray(app),
            "quit" => app.exit(0),
            _ => {}
        });

    #[cfg(target_os = "macos")]
    {
        if let Ok(tray_img) =
            tauri::image::Image::from_bytes(include_bytes!("../icons/tray-icon.png"))
        {
            tray_builder = tray_builder.icon_templated(tray_img);
        } else if let Some(icon) = app.default_window_icon().cloned() {
            tray_builder = tray_builder.icon(icon);
        }
    }
    #[cfg(not(target_os = "macos"))]
    {
        if let Some(icon) = app.default_window_icon().cloned() {
            tray_builder = tray_builder.icon(icon);
        }
    }

    tray_builder.build(app)?;
    Ok(())
}
