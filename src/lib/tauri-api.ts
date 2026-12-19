import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type {
  AppSettings,
  CaptureMeta,
  Rect,
  TranslatedBlock,
  UpdateInfo,
  UpdateProgress,
  WindowRect,
} from "../types/capture";

const IS_WINDOWS =
  typeof navigator !== "undefined" && navigator.userAgent.includes("Windows");

/**
 * Builds the platform-correct custom protocol URL for `sketchshot://`.
 * - macOS / Linux (WKWebView / WebKitGTK): `sketchshot://localhost/<path>`
 * - Windows (WebView2): `http://sketchshot.localhost/<path>`
 */
export function sketchshotUrl(path: string): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return IS_WINDOWS
    ? `http://sketchshot.localhost${normalized}`
    : `sketchshot://localhost${normalized}`;
}

export async function getCaptureMeta(
  screenIndex: number
): Promise<CaptureMeta | null> {
  return invoke<CaptureMeta | null>("get_capture_meta", { screenIndex });
}

export async function notifyOverlayReady(
  screenIndex: number,
  seq: number
): Promise<void> {
  return invoke("overlay_ready", { screenIndex, seq });
}

export async function setActiveScreen(screenIndex: number): Promise<void> {
  return invoke("set_active_screen", { screenIndex });
}

export async function setSelectionLocked(locked: boolean): Promise<void> {
  return invoke("set_selection_locked", { locked });
}

/** Visible windows on a screen (front-to-back) for snapping the selection to a window. */
export async function getWindowRects(
  screenIndex: number,
  seq: number
): Promise<WindowRect[]> {
  return invoke<WindowRect[]>("get_window_rects", { screenIndex, seq });
}

export async function cancelCapture(): Promise<void> {
  return invoke("cancel_capture");
}

export function dismissForCopy(seq: number): Promise<void> {
  return invoke("dismiss_for_copy", { seq });
}

export function restoreAfterCopyError(seq: number): Promise<void> {
  return invoke("restore_after_copy_error", { seq });
}

export async function copyRegion(
  screenIndex: number,
  seq: number,
  rect: Rect
): Promise<void> {
  return invoke("copy_region", {
    screenIndex,
    seq,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function saveRegion(
  screenIndex: number,
  rect: Rect
): Promise<string | null> {
  return invoke<string | null>("save_region", {
    screenIndex,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function copyAnnotatedPng(
  pngBytes: Uint8Array,
  seq?: number
): Promise<void> {
  return invoke(
    "copy_annotated_png",
    pngBytes,
    seq !== undefined ? { headers: { "x-capture-seq": String(seq) } } : undefined
  );
}

export async function saveAnnotatedPng(
  pngBytes: Uint8Array
): Promise<string | null> {
  return invoke<string | null>("save_annotated_png", pngBytes);
}

export async function copyText(text: string): Promise<void> {
  return invoke("copy_text", { text });
}

export async function pinRegion(
  screenIndex: number,
  rect: Rect
): Promise<number> {
  return invoke<number>("pin_region", {
    screenIndex,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function pinAnnotatedPng(
  pngBytes: Uint8Array,
  width: number,
  height: number
): Promise<number> {
  return invoke<number>("pin_annotated_png", pngBytes, {
    headers: {
      "x-pin-width": String(width),
      "x-pin-height": String(height),
    },
  });
}

export async function copyPinImage(pinId: number): Promise<void> {
  return invoke("copy_pin_image", { pinId });
}

export async function savePinImage(pinId: number): Promise<string | null> {
  return invoke<string | null>("save_pin_image", { pinId });
}

export async function closePinWindow(pinId: number): Promise<void> {
  return invoke("close_pin_window", { pinId });
}

export async function getSettings(): Promise<AppSettings> {
  return invoke<AppSettings>("get_settings");
}

export async function updateSettings(
  nextSettings: AppSettings
): Promise<AppSettings> {
  return invoke<AppSettings>("update_settings", { nextSettings });
}

export async function testTranslation(settings: AppSettings): Promise<string> {
  return invoke<string>("test_translation", { settings });
}

export async function translateRegion(
  screenIndex: number,
  rect: Rect
): Promise<TranslatedBlock[]> {
  return invoke<TranslatedBlock[]>("translate_region", {
    screenIndex,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function getAppVersion(): Promise<string> {
  return invoke<string>("get_app_version");
}

export async function getPendingUpdate(): Promise<UpdateInfo | null> {
  return invoke<UpdateInfo | null>("get_pending_update");
}

export async function isUpdateDownloading(): Promise<boolean> {
  return invoke<boolean>("is_update_downloading");
}

export async function checkForUpdate(): Promise<UpdateInfo> {
  return invoke<UpdateInfo>("check_for_update");
}

export async function installUpdate(): Promise<void> {
  return invoke("install_update");
}

export function onUpdateAvailable(
  handler: (info: UpdateInfo) => void
): Promise<UnlistenFn> {
  return listen<UpdateInfo>("update-available", (event) => {
    handler(event.payload);
  });
}

export function onTriggerUpdateCheck(handler: () => void): Promise<UnlistenFn> {
  return listen("trigger-update-check", () => {
    handler();
  });
}

export function onUpdateDownloadProgress(
  handler: (progress: UpdateProgress) => void
): Promise<UnlistenFn> {
  return listen<UpdateProgress>("update-download-progress", (event) => {
    handler(event.payload);
  });
}

export function onUpdateDownloadFinished(
  handler: () => void
): Promise<UnlistenFn> {
  return listen("update-download-finished", () => {
    handler();
  });
}

export function onSettingsChanged(
  handler: (settings: AppSettings) => void
): Promise<UnlistenFn> {
  return listen<AppSettings>("settings-changed", (event) => {
    handler(event.payload);
  });
}

export function onCaptureEnded(handler: (seq: number) => void): Promise<UnlistenFn> {
  return listen<number>("capture-ended", (event) => handler(event.payload));
}

export function onCaptureReady(
  handler: (meta: CaptureMeta) => void
): Promise<UnlistenFn> {
  return listen<CaptureMeta>("capture-ready", (event) => {
    handler(event.payload);
  });
}

export function onActiveScreenChanged(
  handler: (screenIndex: number) => void
): Promise<UnlistenFn> {
  return listen<number>("active-screen-changed", (event) => {
    handler(event.payload);
  });
}
