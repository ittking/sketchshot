import { invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import type { CaptureMeta, Rect } from "../types/capture";

export async function getCaptureMeta(
  screenIndex: number
): Promise<CaptureMeta | null> {
  return invoke<CaptureMeta | null>("get_capture_meta", { screenIndex });
}

export async function notifyOverlayReady(screenIndex: number): Promise<void> {
  return invoke("overlay_ready", { screenIndex });
}

export async function setActiveScreen(screenIndex: number): Promise<void> {
  return invoke("set_active_screen", { screenIndex });
}

export async function setSelectionLocked(locked: boolean): Promise<void> {
  return invoke("set_selection_locked", { locked });
}

export async function cancelCapture(): Promise<void> {
  return invoke("cancel_capture");
}

export async function copyRegion(
  screenIndex: number,
  rect: Rect
): Promise<void> {
  return invoke("copy_region", {
    screenIndex,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function saveRegion(
  screenIndex: number,
  rect: Rect
): Promise<string> {
  return invoke<string>("save_region", {
    screenIndex,
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
  });
}

export async function copyAnnotatedPng(pngBytes: Uint8Array): Promise<void> {
  return invoke("copy_annotated_png", {
    pngBytes: Array.from(pngBytes),
  });
}

export async function saveAnnotatedPng(pngBytes: Uint8Array): Promise<string> {
  return invoke<string>("save_annotated_png", {
    pngBytes: Array.from(pngBytes),
  });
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
