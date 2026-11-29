export interface CaptureMeta {
  seq: number;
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
