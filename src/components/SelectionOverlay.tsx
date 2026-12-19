import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getRecordingMessages, recordingError } from "../i18n/recording";
import { startRecording } from "../lib/recording";
import { getMessages } from "../i18n";
import { composeAnnotatedPngBytes } from "../lib/excalidraw-export";
import {
  copyText,
  dismissForCopy,
  getWindowRects,
  restoreAfterCopyError,
  translateRegion,
} from "../lib/tauri-api";
import { renderTranslationOverlayCanvas } from "../lib/translation-overlay";
import type {
  AnnotationStyle,
  AnnotationTool,
  CaptureMeta,
  Rect,
  ResizeHandle,
  TranslatedBlock,
  WindowRect,
} from "../types/capture";
import { FloatingToolbar } from "./FloatingToolbar";
import { Magnifier } from "./Magnifier";
import { SketchCanvas, type SketchCanvasHandle } from "./SketchCanvas";

interface SelectionOverlayProps {
  meta: CaptureMeta;
  imageSrc: string;
  onBackgroundLoad: (image: HTMLImageElement) => void;
  language: string;
  translationEnabled: boolean;
  isActive: boolean;
  onRequestActivate: () => void;
  onSelectionLockChange: (locked: boolean) => void;
  onCopy: (rect: Rect, annotatedPng: Uint8Array | null) => Promise<void>;
  onSave: (rect: Rect, annotatedPng: Uint8Array | null) => Promise<void>;
  onPin: (rect: Rect, annotatedPng: Uint8Array | null) => Promise<void>;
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

/** Tool that is picked automatically as soon as a selection is made, so users can draw right away. */
const DEFAULT_TOOL_AFTER_SELECT: AnnotationTool = "arrow";

/** A press-and-release that moves less than this (px) counts as a click, i.e. "snap to window". */
const CLICK_DRAG_THRESHOLD = 6;

/** Front-most window containing the point; `windows` must be ordered front-to-back. */
function findWindowAt(windows: WindowRect[], x: number, y: number): WindowRect | null {
  for (const w of windows) {
    if (x >= w.x && x < w.x + w.width && y >= w.y && y < w.y + w.height) {
      return w;
    }
  }
  return null;
}

const DEFAULT_STYLE: AnnotationStyle = {
  strokeColor: "#d0bfff",
  backgroundColor: "transparent",
  strokeWidth: 2,
  roughness: 1,
  mosaicBlockSize: 8,
  mosaicPattern: "pixel",
};

const TOOL_STYLES_STORAGE_KEY = "sketchshot.toolStyles.v1";

const ALL_TOOLS: AnnotationTool[] = [
  "selection",
  "rectangle",
  "ellipse",
  "arrow",
  "line",
  "freedraw",
  "highlighter",
  "sticky",
  "text",
  "step",
  "mosaic",
  "eraser",
];

function createDefaultToolStyles(): Record<AnnotationTool, AnnotationStyle> {
  const map = {} as Record<AnnotationTool, AnnotationStyle>;
  for (const tool of ALL_TOOLS) {
    if (tool === "sticky") {
      map[tool] = {
        ...DEFAULT_STYLE,
        strokeColor: "#1e1e1e",
        backgroundColor: "#e5dbff",
      };
    } else {
      map[tool] = { ...DEFAULT_STYLE };
    }
  }
  return map;
}

function loadToolStyles(): Record<AnnotationTool, AnnotationStyle> {
  const defaults = createDefaultToolStyles();
  try {
    const raw = window.localStorage.getItem(TOOL_STYLES_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Record<AnnotationTool, Partial<AnnotationStyle>>>;
    for (const tool of ALL_TOOLS) {
      const saved = parsed?.[tool];
      if (saved && typeof saved === "object") {
        defaults[tool] = {
          ...defaults[tool],
          ...saved,
        };
      }
    }
  } catch {
    // Ignore storage read errors and fall back to defaults
  }
  return defaults;
}

function saveToolStyles(styles: Record<AnnotationTool, AnnotationStyle>): void {
  try {
    window.localStorage.setItem(TOOL_STYLES_STORAGE_KEY, JSON.stringify(styles));
  } catch {
    // Ignore storage write errors
  }
}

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
  onBackgroundLoad,
  language,
  translationEnabled,
  isActive,
  onRequestActivate,
  onSelectionLockChange,
  onCopy,
  onSave,
  onPin,
  onCancel,
}) => {
  const t = getMessages(language);
  const [rect, setRect] = useState<Rect | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<AnnotationTool | null>(null);
  const [toolStyles, setToolStyles] = useState<Record<AnnotationTool, AnnotationStyle>>(
    () => loadToolStyles()
  );
  const [nextStepNumber, setNextStepNumber] = useState<number>(1);
  const [translating, setTranslating] = useState(false);
  const [translatedBlocks, setTranslatedBlocks] = useState<TranslatedBlock[]>([]);
  const [showTranslation, setShowTranslation] = useState(false);
  const [translationDataUrl, setTranslationDataUrl] = useState<string | null>(null);
  const [selectedElementKind, setSelectedElementKind] = useState<AnnotationTool | null>(
    null
  );
  const [selectedElementStyle, setSelectedElementStyle] = useState<AnnotationStyle | null>(
    null
  );
  const [cursorPos, setCursorPos] = useState<{ x: number; y: number } | null>(null);
  const pendingCursorRef = useRef<{ x: number; y: number } | null>(null);
  const cursorRafRef = useRef<number | null>(null);
  const [windowRects, setWindowRects] = useState<WindowRect[]>([]);
  // Rect being dragged out in the current "creating" interaction (avoids side effects in setState updaters)
  const creatingRectRef = useRef<Rect | null>(null);
  // Window under the cursor at mouse-down; used if the gesture turns out to be a click, not a drag
  const snapCandidateRef = useRef<WindowRect | null>(null);

  // Fetch the visible windows captured together with this screenshot (for hover-to-snap)
  useEffect(() => {
    let cancelled = false;
    setWindowRects([]);
    getWindowRects(meta.screenIndex, meta.seq)
      .then((rects) => {
        if (!cancelled) setWindowRects(rects);
      })
      .catch(() => {
        // Window snapping is an enhancement; free-form selection still works without it
      });
    return () => {
      cancelled = true;
    };
  }, [meta.screenIndex, meta.seq]);
  useEffect(() => {
    return () => {
      if (cursorRafRef.current !== null) {
        cancelAnimationFrame(cursorRafRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (!errorMsg) return;
    const timer = window.setTimeout(() => setErrorMsg(null), 4500);
    return () => window.clearTimeout(timer);
  }, [errorMsg]);
  const currentHexRef = useRef<string>("#000000");

  const bgImageRef = useRef<HTMLImageElement>(null);
  const sketchRef = useRef<SketchCanvasHandle>(null);
  const interactionRef = useRef<Interaction>({ type: "idle" });
  const [isDragging, setIsDragging] = useState(false);

  const vw = meta.logicalWidth || window.innerWidth;
  const vh = meta.logicalHeight || window.innerHeight;

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 1300);
  }, []);

  // Reset state whenever a new capture arrives
  useEffect(() => {
    setRect(null);
    setBusy(false);
    setErrorMsg(null);
    setActiveTool(null);
    setSelectedElementKind(null);
    setSelectedElementStyle(null);
    setNextStepNumber(1);
    setTranslating(false);
    setTranslatedBlocks([]);
    setShowTranslation(false);
    setTranslationDataUrl(null);
    interactionRef.current = { type: "idle" };
    creatingRectRef.current = null;
    snapCandidateRef.current = null;
    setIsDragging(false);
  }, [meta.seq]);

  // Clear cached translation overlay if selection box moves or resizes
  useEffect(() => {
    if (isDragging && translatedBlocks.length > 0) {
      setTranslatedBlocks([]);
      setShowTranslation(false);
      setTranslationDataUrl(null);
    }
  }, [isDragging, translatedBlocks.length]);

  // Clear local selection if another screen becomes active
  useEffect(() => {
    if (!isActive) {
      setRect(null);
      setActiveTool(null);
      setCursorPos(null);
      interactionRef.current = { type: "idle" };
      creatingRectRef.current = null;
      snapCandidateRef.current = null;
      setIsDragging(false);
    }
  }, [isActive]);

  const effectiveStyle: AnnotationStyle =
    activeTool === "selection" && selectedElementKind && selectedElementStyle
      ? selectedElementStyle
      : activeTool
        ? toolStyles[activeTool]
        : DEFAULT_STYLE;

  const handleSelectTool = useCallback((tool: AnnotationTool) => {
    setActiveTool((prev) => (prev === tool ? null : tool));
  }, []);

  const handleChangeStyle = useCallback(
    (patch: Partial<AnnotationStyle>) => {
      if (activeTool === "selection" && selectedElementKind !== null) {
        setSelectedElementStyle((prev) => ({
          ...(prev ?? toolStyles[selectedElementKind]),
          ...patch,
        }));
        sketchRef.current?.applySelectedElementStyle(patch);
        return;
      }

      if (activeTool !== null) {
        setToolStyles((prev) => {
          const next = {
            ...prev,
            [activeTool]: {
              ...prev[activeTool],
              ...patch,
            },
          };
          saveToolStyles(next);
          return next;
        });

        if (activeTool === "sticky" && (patch.strokeColor || patch.backgroundColor)) {
          sketchRef.current?.applySelectedElementStyle({
            strokeColor: patch.strokeColor,
            backgroundColor: patch.backgroundColor,
          });
        }
      }
    },
    [activeTool, selectedElementKind, toolStyles]
  );

  const handleStickyCreated = useCallback(() => {
    setActiveTool("selection");
    setSelectedElementKind("sticky");
    setSelectedElementStyle(toolStyles.sticky);
  }, [toolStyles.sticky]);

  const handleElementSelectionChange = useCallback(
    (kind: AnnotationTool | null, stylePatch?: Partial<AnnotationStyle>) => {
      setSelectedElementKind(kind);
      if (!kind) {
        setSelectedElementStyle(null);
        return;
      }
      const base = toolStyles[kind];
      setSelectedElementStyle({
        ...base,
        strokeColor: stylePatch?.strokeColor ?? base.strokeColor,
        backgroundColor: stylePatch?.backgroundColor ?? base.backgroundColor,
        strokeWidth: stylePatch?.strokeWidth ?? base.strokeWidth,
        mosaicPattern: stylePatch?.mosaicPattern ?? base.mosaicPattern,
        mosaicBlockSize: stylePatch?.mosaicBlockSize ?? base.mosaicBlockSize,
      });
    },
    [toolStyles]
  );

  const exportWithAnnotations = useCallback(
    async (target: Rect, beforeComposite?: () => Promise<void>): Promise<Uint8Array | null> => {
      const bgImg = bgImageRef.current;
      const api = sketchRef.current?.getApi() ?? null;
      if (!bgImg) return null;
      return composeAnnotatedPngBytes(
        bgImg,
        meta,
        target,
        api,
        showTranslation ? translatedBlocks : [],
        beforeComposite
      );
    },
    [meta, showTranslation, translatedBlocks]
  );

  const handleTranslate = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || translating) return;

    // If already translated for this selection, toggle between translated and original view
    if (translatedBlocks.length > 0) {
      const nextShow = !showTranslation;
      setShowTranslation(nextShow);
      showToast(nextShow ? t.showingTranslationToast : t.showingOriginalToast);
      return;
    }

    setTranslating(true);
    setErrorMsg(null);
    showToast(t.translatingToast);
    try {
      const blocks = await translateRegion(meta.screenIndex, rect);
      if (blocks.length === 0) {
        showToast(t.noTextFoundToast);
        return;
      }
      setTranslatedBlocks(blocks);
      setShowTranslation(true);
      if (bgImageRef.current) {
        const canvas = renderTranslationOverlayCanvas(
          bgImageRef.current,
          meta,
          rect,
          blocks
        );
        setTranslationDataUrl(canvas.toDataURL("image/png"));
        canvas.width = canvas.height = 0;
      }
      showToast(t.translatedToast(blocks.length));
    } catch (err) {
      setErrorMsg(String(err));
    } finally {
      setTranslating(false);
    }
  }, [rect, translating, translatedBlocks, showTranslation, meta, showToast, t]);

  const handleCopy = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    try {
      const annotatedPng = await exportWithAnnotations(target, () => dismissForCopy(meta.seq));
      await onCopy(target, annotatedPng);
    } catch (err) {
      setErrorMsg(String(err));
      setBusy(false);
      await restoreAfterCopyError(meta.seq);
    }
  }, [rect, busy, exportWithAnnotations, onCopy, meta.seq]);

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

  const recordingSupported = /Macintosh/.test(navigator.userAgent);
  const recordingTooSmall = rect !== null && [
    [rect.x, rect.width, meta.width / meta.logicalWidth, meta.width],
    [rect.y, rect.height, meta.height / meta.logicalHeight, meta.height],
  ].some(([start, length, scale, limit]) =>
    Math.min(limit, Math.round((start + length) * scale)) - Math.max(0, Math.round(start * scale)) < 64,
  );

  const handleRecord = async () => {
    if (!rect || busy || recordingTooSmall) return;
    setBusy(true);
    setErrorMsg(null);
    try {
      await startRecording(meta.screenIndex, meta.seq, rect);
      setRect(null);
      setActiveTool(null);
    } catch (error) {
      setErrorMsg(recordingError(getRecordingMessages(language), error));
    } finally {
      setBusy(false);
    }
  };

  const handlePin = useCallback(async () => {
    if (!rect || rect.width < MIN_SIZE || rect.height < MIN_SIZE || busy) return;
    const target = rect;
    setBusy(true);
    setErrorMsg(null);
    try {
      const annotatedPng = await exportWithAnnotations(target);
      setRect(null);
      setActiveTool(null);
      await onPin(target, annotatedPng);
    } catch (err) {
      setRect(target);
      setErrorMsg(String(err));
      setBusy(false);
    }
  }, [rect, busy, exportWithAnnotations, onPin]);

  const handleCancel = useCallback(async () => {
    setRect(null);
    setActiveTool(null);
    setBusy(false);
    interactionRef.current = { type: "idle" };
    setIsDragging(false);
    await onCancel();
  }, [onCancel]);

  const hasValidRect =
    isActive && rect !== null && rect.width >= MIN_SIZE && rect.height >= MIN_SIZE;

  const showMagnifier =
    isActive &&
    cursorPos !== null &&
    (!hasValidRect || interactionRef.current.type === "creating");

  // Window under the cursor while there is no selection yet: previewed as a highlight,
  // and selected by a plain click (dragging still draws a free-form region)
  const hoverWindow = useMemo(
    () =>
      isActive && !hasValidRect && !isDragging && cursorPos
        ? findWindowAt(windowRects, cursorPos.x, cursorPos.y)
        : null,
    [isActive, hasValidRect, isDragging, cursorPos, windowRects]
  );
  // Keyboard shortcuts: Esc, Enter, C (copy HEX color), Arrow nudge
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditingTextInput()) {
        return;
      }

      if (e.key === "Escape") {
        // 1. If user is mid-drawing a multi-point arrow/line or text, let Excalidraw finish it first
        if (sketchRef.current?.isDrawingLinearOrText()) {
          window.setTimeout(() => {
            setActiveTool(null);
            sketchRef.current?.clearSelection();
          }, 0);
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        // 2. If any annotation tool is active, first Esc deactivates it (back to dragging/adjusting selection)
        if (hasValidRect && activeTool !== null) {
          setActiveTool(null);
          sketchRef.current?.clearSelection();
          return;
        }
        // 3. No active tool (or pressing Esc again) -> cancel and exit capture immediately
        void handleCancel();
        return;
      }

      if (!isActive) return;

      // Backspace / Delete removes currently selected annotation element(s) (undoable with ⌘Z)
      if (
        (e.key === "Backspace" || e.key === "Delete") &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey
      ) {
        if (sketchRef.current?.deleteSelected()) {
          e.preventDefault();
          e.stopPropagation();
          return;
        }
      }

      // Press 'C' while magnifier is visible to copy the sampled HEX color
      if (
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        e.key.toLowerCase() === "c" &&
        showMagnifier
      ) {
        e.preventDefault();
        const hex = currentHexRef.current;
        void copyText(hex).then(() => showToast(t.copiedHex(hex)));
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && activeTool !== null) {
        return;
      }

      if (e.key === "Enter" && rect && rect.width >= MIN_SIZE && rect.height >= MIN_SIZE) {
        e.preventDefault();
        void handleCopy();
        return;
      }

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

    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [isActive, activeTool, hasValidRect, rect, showMagnifier, vw, vh, handleCancel, handleCopy, showToast]);

  // Pointer drag tracking
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const state = interactionRef.current;
      if (state.type === "idle") return;

      const cx = clamp(e.clientX, 0, vw);
      const cy = clamp(e.clientY, 0, vh);
      setCursorPos({ x: cx, y: cy });

      if (state.type === "creating") {
        const next = normalizeRect(state.startX, state.startY, cx, cy);
        creatingRectRef.current = next;
        setRect(next);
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
      const state = interactionRef.current;
      if (state.type === "idle") return;

      interactionRef.current = { type: "idle" };
      setIsDragging(false);

      if (state.type === "creating") {
        const drawn = creatingRectRef.current;
        const snapTarget = snapCandidateRef.current;
        creatingRectRef.current = null;
        snapCandidateRef.current = null;

        // A click (no real drag) on a window selects that whole window
        const isClick =
          drawn === null ||
          (drawn.width < CLICK_DRAG_THRESHOLD && drawn.height < CLICK_DRAG_THRESHOLD);
        if (isClick && snapTarget) {
          setRect({
            x: snapTarget.x,
            y: snapTarget.y,
            width: snapTarget.width,
            height: snapTarget.height,
          });
          onSelectionLockChange(true);
          setActiveTool(DEFAULT_TOOL_AFTER_SELECT);
          return;
        }

        const valid = drawn !== null && drawn.width >= MIN_SIZE && drawn.height >= MIN_SIZE;
        setRect(valid ? drawn : null);
        onSelectionLockChange(valid);
        if (valid) {
          // Ready to annotate immediately, no need to pick a tool from the toolbar first
          setActiveTool(DEFAULT_TOOL_AFTER_SELECT);
        }
        return;
      }

      // Moving / resizing an existing selection keeps whatever tool state it had
      setRect((prev) => {
        const valid = prev !== null && prev.width >= MIN_SIZE && prev.height >= MIN_SIZE;
        onSelectionLockChange(valid);
        return valid ? prev : null;
      });
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, [vw, vh, onSelectionLockChange]);

  const handlePointerEnterOrMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isActive) {
      onRequestActivate();
    }
    if (hasValidRect && interactionRef.current.type !== "creating") {
      return;
    }
    pendingCursorRef.current = { x: e.clientX, y: e.clientY };
    if (cursorRafRef.current === null) {
      cursorRafRef.current = requestAnimationFrame(() => {
        cursorRafRef.current = null;
        if (pendingCursorRef.current) {
          setCursorPos(pendingCursorRef.current);
        }
      });
    }
  };

  const handleBackdropMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 2) return;
    if (e.button !== 0) return;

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
    creatingRectRef.current = { x: e.clientX, y: e.clientY, width: 0, height: 0 };
    snapCandidateRef.current = findWindowAt(windowRects, e.clientX, e.clientY);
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
        if (showMagnifier) {
          const hex = currentHexRef.current;
          void copyText(hex).then(() => showToast(t.copiedHex(hex)));
          return;
        }
        void handleCancel();
      }}
    >
      <img
        ref={bgImageRef}
        className="capture-bg"
        src={imageSrc}
        onLoad={(event) => onBackgroundLoad(event.currentTarget)}
        crossOrigin="anonymous"
        alt=""
        draggable={false}
      />

      {isActive && !hasValidRect && !hoverWindow && <div className="capture-dim-full" />}

      {isActive && !hasValidRect && (
        <div className="capture-hint">{t.captureHint}</div>
      )}

      {hoverWindow && (
        <div
          className="selection-box selection-box--hover"
          style={{
            left: hoverWindow.x,
            top: hoverWindow.y,
            width: hoverWindow.width,
            height: hoverWindow.height,
          }}
        >
          <div className={`size-badge ${hoverWindow.y < 32 ? "size-badge--inside" : ""}`}>
            {Math.round(hoverWindow.width * (meta.width / Math.max(1, meta.logicalWidth)))} ×{" "}
            {Math.round(hoverWindow.height * (meta.height / Math.max(1, meta.logicalHeight)))}
          </div>
        </div>
      )}

      {showMagnifier && cursorPos && (
        <Magnifier
          bgImage={bgImageRef.current}
          meta={meta}
          language={language}
          cursorX={cursorPos.x}
          cursorY={cursorPos.y}
          viewportWidth={vw}
          viewportHeight={vh}
          onHexChange={(hex) => {
            currentHexRef.current = hex;
          }}
        />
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
            {showTranslation && translationDataUrl && (
              <img
                className="translation-overlay-img"
                src={translationDataUrl}
                alt=""
                draggable={false}
              />
            )}

            <SketchCanvas
              ref={sketchRef}
              activeTool={activeTool}
              style={effectiveStyle}
              bgImage={bgImageRef.current}
              meta={meta}
              selectionRect={rect}
              nextStepNumber={nextStepNumber}
              onStepPlaced={() => setNextStepNumber((n) => n + 1)}
              onStickyCreated={handleStickyCreated}
              onElementSelectionChange={handleElementSelectionChange}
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
              language={language}
              translationEnabled={translationEnabled}
              busy={busy}
              translating={translating}
              translationActive={showTranslation && translatedBlocks.length > 0}
              hasTranslation={translatedBlocks.length > 0}
              activeTool={activeTool}
              selectedElementKind={selectedElementKind}
              style={effectiveStyle}
              nextStepNumber={nextStepNumber}
              onSelectTool={handleSelectTool}
              onChangeStyle={handleChangeStyle}
              onResetStepNumber={() => setNextStepNumber(1)}
              onTranslate={() => void handleTranslate()}
              onUndo={() => sketchRef.current?.undo()}
              onRedo={() => sketchRef.current?.redo()}
              onPin={handlePin}
              onCopy={handleCopy}
              onSave={handleSave}
              onRecord={recordingSupported ? handleRecord : undefined}
              recordingTooSmall={recordingTooSmall}
              onCancel={handleCancel}
            />
          )}
        </>
      )}

      {toastMsg && <div className="capture-toast">{toastMsg}</div>}
      {errorMsg && (
        <div
          className="capture-error"
          role="alert"
          style={{ cursor: "pointer" }}
          onMouseDown={(e) => e.stopPropagation()}
          onClick={() => setErrorMsg(null)}
        >
          {errorMsg}
        </div>
      )}
    </div>
  );
};
