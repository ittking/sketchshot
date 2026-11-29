import React, { useCallback, useEffect, useRef, useState } from "react";
import type { CaptureMeta, Rect, ResizeHandle } from "../types/capture";
import { FloatingToolbar } from "./FloatingToolbar";

interface SelectionOverlayProps {
  meta: CaptureMeta;
  imageSrc: string;
  isActive: boolean;
  onRequestActivate: () => void;
  onSelectionLockChange: (locked: boolean) => void;
  onCopy: (rect: Rect) => Promise<void>;
  onSave: (rect: Rect) => Promise<void>;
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
  const interactionRef = useRef<Interaction>({ type: "idle" });
  const [isDragging, setIsDragging] = useState(false);

  const vw = meta.logicalWidth || window.innerWidth;
  const vh = meta.logicalHeight || window.innerHeight;

  // Reset selection whenever a new capture arrives
  useEffect(() => {
    setRect(null);
    setBusy(false);
    setErrorMsg(null);
    interactionRef.current = { type: "idle" };
    setIsDragging(false);
  }, [meta.seq]);

  // Clear local selection if another screen becomes active
  useEffect(() => {
    if (!isActive) {
      setRect(null);
      interactionRef.current = { type: "idle" };
      setIsDragging(false);
    }
  }, [isActive]);

  const handleCopy = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    setRect(null);
    try {
      await onCopy(target);
    } catch (err) {
      setRect(target);
      setErrorMsg(String(err));
      setBusy(false);
    }
  }, [rect, busy, onCopy]);

  const handleSave = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    setRect(null);
    try {
      await onSave(target);
    } catch (err) {
      setRect(target);
      setErrorMsg(String(err));
      setBusy(false);
    }
  }, [rect, busy, onSave]);

  const handleCancel = useCallback(async () => {
    setRect(null);
    setBusy(false);
    interactionRef.current = { type: "idle" };
    setIsDragging(false);
    await onCancel();
  }, [onCancel]);

  // Keyboard shortcuts: Esc, Enter, Arrow nudge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        void handleCancel();
        return;
      }

      if (!isActive) return;

      if (e.key === "Enter" && rect && rect.width >= MIN_SIZE && rect.height >= MIN_SIZE) {
        e.preventDefault();
        void handleCopy();
        return;
      }

      if (rect && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.key)) {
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
  }, [isActive, rect, vw, vh, handleCancel, handleCopy]);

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
        className="capture-bg"
        src={imageSrc}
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
            className="selection-box"
            style={{
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
            }}
            onMouseDown={handleSelectionMouseDown}
            onDoubleClick={(e) => {
              e.stopPropagation();
              void handleCopy();
            }}
          >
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
