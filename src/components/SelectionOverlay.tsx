import React, { useCallback, useEffect, useRef, useState } from "react";
import { composeAnnotatedPngBytes } from "../lib/excalidraw-export";
import type {
  AnnotationStyle,
  AnnotationTool,
  CaptureMeta,
  Rect,
  ResizeHandle,
} from "../types/capture";
import { FloatingToolbar } from "./FloatingToolbar";
import { SketchCanvas, type SketchCanvasHandle } from "./SketchCanvas";

interface SelectionOverlayProps {
  meta: CaptureMeta;
  imageSrc: string;
  isActive: boolean;
  onRequestActivate: () => void;
  onSelectionLockChange: (locked: boolean) => void;
  onCopy: (rect: Rect, annotatedPng: Uint8Array | null) => Promise<void>;
  onSave: (rect: Rect, annotatedPng: Uint8Array | null) => Promise<void>;
  onCancel: () => Promise<void>;
}

type Interaction =
  | { type: "idle" }
  | { type: "creating"; startX: number; startY: number }
  | { type: "moving"; startX: number; startY: number; origin: Rect }
  | {
      type: "resizing";
      handle: ResizeHandle;
      startX: number;
      startY: number;
      origin: Rect;
    };

const HANDLES: ResizeHandle[] = ["nw", "n", "ne", "e", "se", "s", "sw", "w"];
const MIN_SIZE = 4;

const DEFAULT_STYLE: AnnotationStyle = {
  strokeColor: "#e03131",
  backgroundColor: "transparent",
  strokeWidth: 2,
  roughness: 1,
};

function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

function normalizeRect(x1: number, y1: number, x2: number, y2: number): Rect {
  const left = Math.min(x1, x2);
  const top = Math.min(y1, y2);
  return {
    x: left,
    y: top,
    width: Math.abs(x2 - x1),
    height: Math.abs(y2 - y1),
  };
}

function isEditingTextInput(): boolean {
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName.toUpperCase();
  return tag === "TEXTAREA" || tag === "INPUT" || (el as HTMLElement).isContentEditable;
}

export const SelectionOverlay: React.FC<SelectionOverlayProps> = ({
  meta,
  imageSrc,
  isActive,
  onRequestActivate,
  onSelectionLockChange,
  onCopy,
  onSave,
  onCancel,
}) => {
  const [rect, setRect] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<AnnotationTool | null>(null);
  const [style, setStyle] = useState<AnnotationStyle>(DEFAULT_STYLE);
  const [lastStandardColor, setLastStandardColor] = useState<string>("#e03131");
  const [lastHighlighterColor, setLastHighlighterColor] = useState<string>("#ffe066");
  const [lastStickyTheme, setLastStickyTheme] = useState<{ bg: string; stroke: string }>({
    bg: "#fff3bf",
    stroke: "#f08c00",
  });

  const bgImageRef = useRef<HTMLImageElement>(null);
  const sketchRef = useRef<SketchCanvasHandle>(null);
  const interactionRef = useRef<Interaction>({ type: "idle" });
  const [isDragging, setIsDragging] = useState(false);

  const vw = meta.logicalWidth || window.innerWidth;
  const vh = meta.logicalHeight || window.innerHeight;

  // Reset state whenever a new capture arrives
  useEffect(() => {
    setRect(null);
    setBusy(false);
    setErrorMsg(null);
    setActiveTool(null);
    interactionRef.current = { type: "idle" };
    setIsDragging(false);
  }, [meta.seq]);

  // Clear local selection if another screen becomes active
  useEffect(() => {
    if (!isActive) {
      setRect(null);
      setActiveTool(null);
      interactionRef.current = { type: "idle" };
      setIsDragging(false);
    }
  }, [isActive]);

  const handleSelectTool = useCallback(
    (tool: AnnotationTool) => {
      setActiveTool((prev) => {
        if (prev === tool) {
          return null;
        }
        if (tool === "highlighter") {
          setStyle((s) => ({
            ...s,
            strokeColor: lastHighlighterColor,
            backgroundColor: "transparent",
          }));
        } else if (tool === "sticky") {
          setStyle((s) => ({
            ...s,
            strokeColor: lastStickyTheme.stroke,
            backgroundColor: lastStickyTheme.bg,
          }));
        } else if (prev === "highlighter" || prev === "sticky") {
          setStyle((s) => ({
            ...s,
            strokeColor: lastStandardColor,
            backgroundColor: "transparent",
          }));
        }
        return tool;
      });
    },
    [lastHighlighterColor, lastStandardColor, lastStickyTheme]
  );

  const handleChangeStyle = useCallback(
    (patch: Partial<AnnotationStyle>) => {
      setStyle((prev) => {
        const next = { ...prev, ...patch };
        if (activeTool === "sticky" && patch.backgroundColor && patch.strokeColor) {
          setLastStickyTheme({ bg: patch.backgroundColor, stroke: patch.strokeColor });
        } else if (patch.strokeColor) {
          if (activeTool === "highlighter") {
            setLastHighlighterColor(patch.strokeColor);
          } else {
            setLastStandardColor(patch.strokeColor);
          }
        }
        return next;
      });
    },
    [activeTool]
  );

  const exportWithAnnotations = useCallback(
    async (target: Rect): Promise<Uint8Array | null> => {
      const bgImg = bgImageRef.current;
      const api = sketchRef.current?.getApi() ?? null;
      if (!bgImg || !api) return null;
      return composeAnnotatedPngBytes(bgImg, meta, target, api);
    },
    [meta]
  );

  const handleCopy = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    try {
      const annotatedPng = await exportWithAnnotations(target);
      setRect(null);
      setActiveTool(null);
      await onCopy(target, annotatedPng);
    } catch (err) {
      setRect(target);
      setErrorMsg(String(err));
      setBusy(false);
    }
  }, [rect, busy, exportWithAnnotations, onCopy]);

  const handleSave = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    try {
      const annotatedPng = await exportWithAnnotations(target);
      setRect(null);
      setActiveTool(null);
      await onSave(target, annotatedPng);
    } catch (err) {
      setRect(target);
      setErrorMsg(String(err));
      setBusy(false);
    }
  }, [rect, busy, exportWithAnnotations, onSave]);

  const handleCancel = useCallback(async () => {
    setRect(null);
    setActiveTool(null);
    setBusy(false);
    interactionRef.current = { type: "idle" };
    setIsDragging(false);
    await onCancel();
  }, [onCancel]);

  // Keyboard shortcuts: Esc, Enter, Undo/Redo, Arrow nudge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // Do not hijack keys while user is typing hand-drawn text inside Excalidraw
      if (isEditingTextInput()) {
        return;
      }

      if (e.key === "Escape") {
        e.preventDefault();
        void handleCancel();
        return;
      }

      if (!isActive) return;

      // Cmd+Z / Cmd+Shift+Z for Excalidraw undo/redo
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && activeTool !== null) {
        return;
      }

      if (e.key === "Enter" && rect && rect.width >= MIN_SIZE && rect.height >= MIN_SIZE) {
        e.preventDefault();
        void handleCopy();
        return;
      }

      // Only nudge the selection box with arrow keys when not actively annotating
      if (
        activeTool === null &&
        rect &&
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        setRect((prev) => {
          if (!prev) return prev;
          let { x, y } = prev;
          if (e.key === "ArrowLeft") x -= step;
          if (e.key === "ArrowRight") x += step;
          if (e.key === "ArrowUp") y -= step;
          if (e.key === "ArrowDown") y += step;
          return {
            ...prev,
            x: clamp(x, 0, Math.max(0, vw - prev.width)),
            y: clamp(y, 0, Math.max(0, vh - prev.height)),
          };
        });
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isActive, activeTool, rect, vw, vh, handleCancel, handleCopy]);

  // Pointer drag tracking
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const state = interactionRef.current;
      if (state.type === "idle") return;

      const cx = clamp(e.clientX, 0, vw);
      const cy = clamp(e.clientY, 0, vh);

      if (state.type === "creating") {
        setRect(normalizeRect(state.startX, state.startY, cx, cy));
        return;
      }

      if (state.type === "moving") {
        const dx = cx - state.startX;
        const dy = cy - state.startY;
        const nextX = clamp(state.origin.x + dx, 0, Math.max(0, vw - state.origin.width));
        const nextY = clamp(state.origin.y + dy, 0, Math.max(0, vh - state.origin.height));
        setRect({
          ...state.origin,
          x: nextX,
          y: nextY,
        });
        return;
      }

      if (state.type === "resizing") {
        const { origin, handle } = state;
        let x1 = origin.x;
        let y1 = origin.y;
        let x2 = origin.x + origin.width;
        let y2 = origin.y + origin.height;

        if (handle.includes("w")) x1 = cx;
        if (handle.includes("e")) x2 = cx;
        if (handle.includes("n")) y1 = cy;
        if (handle.includes("s")) y2 = cy;

        setRect(normalizeRect(x1, y1, x2, y2));
      }
    };

    const onMouseUp = () => {
      if (interactionRef.current.type !== "idle") {
        interactionRef.current = { type: "idle" };
        setIsDragging(false);
        setRect((prev) => {
          const valid = prev !== null && prev.width >= MIN_SIZE && prev.height >= MIN_SIZE;
          onSelectionLockChange(valid);
          return valid ? prev : null;
        });
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [vw, vh, onSelectionLockChange]);

  const handlePointerEnterOrMove = () => {
    if (!isActive) {
      onRequestActivate();
    }
  };

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      void handleCancel();
      return;
    }
    if (e.button !== 0) return;

    // If user is already annotating, clicking outside shouldn't destroy their annotations
    if (activeTool !== null && rect) {
      return;
    }

    if (!isActive) {
      onRequestActivate();
    }

    onSelectionLockChange(true);
    interactionRef.current = {
      type: "creating",
      startX: e.clientX,
      startY: e.clientY,
    };
    setIsDragging(true);
    setRect({ x: e.clientX, y: e.clientY, width: 0, height: 0 });
  };

  const handleSelectionMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !rect) return;
    if (activeTool !== null) return;
    e.stopPropagation();
    interactionRef.current = {
      type: "moving",
      startX: e.clientX,
      startY: e.clientY,
      origin: rect,
    };
    setIsDragging(true);
  };

  const handleResizeMouseDown =
    (handle: ResizeHandle) => (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !rect) return;
      e.stopPropagation();
      interactionRef.current = {
        type: "resizing",
        handle,
        startX: e.clientX,
        startY: e.clientY,
        origin: rect,
      };
      setIsDragging(true);
    };

  const hasValidRect =
    isActive && rect !== null && rect.width >= MIN_SIZE && rect.height >= MIN_SIZE;
  const badgeInside = rect ? rect.y < 32 : false;

  return (
    <div
      className="capture-root"
      style={{ cursor: isActive ? "crosshair" : "default" }}
      onMouseEnter={handlePointerEnterOrMove}
      onMouseMove={handlePointerEnterOrMove}
      onMouseDown={handleBackdropMouseDown}
      onContextMenu={(e) => {
        e.preventDefault();
        void handleCancel();
      }}
    >
      <img
        ref={bgImageRef}
        className="capture-bg"
        src={imageSrc}
        crossOrigin="anonymous"
        alt=""
        draggable={false}
      />

      {isActive && !hasValidRect && <div className="capture-dim-full" />}

      {isActive && !hasValidRect && (
        <div className="capture-hint">
          拖拽框选截图区域 · 移动鼠标可切换显示器 · Esc 或右键取消
        </div>
      )}

      {hasValidRect && rect && (
        <>
          <div
            className={`selection-box ${activeTool !== null ? "selection-box--annotating" : ""}`}
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
            onMouseDown={handleSelectionMouseDown}
            onDoubleClick={(e) => {
              if (activeTool !== null) return;
              e.stopPropagation();
              void handleCopy();
            }}
          >
            <SketchCanvas
              ref={sketchRef}
              activeTool={activeTool}
              style={style}
            />

            <div
              className={`size-badge ${badgeInside ? "size-badge--inside" : ""}`}
            >
              {Math.round(rect.width * (meta.width / Math.max(1, meta.logicalWidth)))} ×{" "}
              {Math.round(rect.height * (meta.height / Math.max(1, meta.logicalHeight)))}
            </div>

            {HANDLES.map((h) => (
              <div
                key={h}
                className={`resize-handle resize-handle--${h}`}
                onMouseDown={handleResizeMouseDown(h)}
              />
            ))}
          </div>

          {!isDragging && (
            <FloatingToolbar
              rect={rect}
              viewportWidth={vw}
              viewportHeight={vh}
              busy={busy}
              activeTool={activeTool}
              style={style}
              onSelectTool={handleSelectTool}
              onChangeStyle={handleChangeStyle}
              onUndo={() => sketchRef.current?.undo()}
              onRedo={() => sketchRef.current?.redo()}
              onCopy={handleCopy}
              onSave={handleSave}
              onCancel={handleCancel}
            />
          )}
        </>
      )}

      {errorMsg && <div className="capture-error">{errorMsg}</div>}
    </div>
  );
};
