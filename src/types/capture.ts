export interface CaptureMeta {
  seq: number;
  mode: "capture" | "laser" | string;
  screenIndex: number;
  isActive: boolean;
  width: number;
  height: number;
  logicalWidth: number;
  logicalHeight: number;
  monitorX: number;
  monitorY: number;
  scaleFactor: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type ResizeHandle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";

/** A visible window on one screen, in logical pixels relative to that screen's top-left. */
export interface WindowRect extends Rect {
  title: string;
  appName: string;
}

export type AnnotationTool =
  | "selection"
  | "rectangle"
  | "ellipse"
  | "arrow"
  | "line"
  | "freedraw"
  | "highlighter"
  | "sticky"
  | "text"
  | "step"
  | "mosaic"
  | "eraser";

export type MosaicPattern =
  | "pixel"
  | "zebra"
  | "mushroom"
  | "confetti"
  | "hatch";

export interface AnnotationStyle {
  strokeColor: string;
  backgroundColor: string;
  strokeWidth: 1 | 2 | 4;
  roughness: 1 | 2;
  mosaicBlockSize: 8 | 14 | 22;
  mosaicPattern: MosaicPattern;
}

export interface AppSettings {
  language: string;
  captureShortcut: string;
  laserShortcut: string;
  translationEnabled: boolean;
  targetLanguage: string;
  launchAtLogin: boolean;
  autoCheckUpdates: boolean;
}

export interface UpdateInfo {
  available: boolean;
  currentVersion: string;
  version?: string | null;
  notes?: string | null;
  pubDate?: string | null;
}

export interface UpdateProgress {
  downloaded: number;
  total?: number | null;
}

export interface TranslatedBlock {
  originalText: string;
  translatedText: string;
  /** Normalized coordinates (0..1) relative to the selected capture region */
  x: number;
  y: number;
  width: number;
  height: number;
}
