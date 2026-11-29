import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  CaptureUpdateAction,
  convertToExcalidrawElements,
  Excalidraw,
} from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type {
  AnnotationStyle,
  AnnotationTool,
  CaptureMeta,
  MosaicPattern,
  Rect,
} from "../types/capture";

export interface SketchCanvasHandle {
  getApi: () => ExcalidrawImperativeAPI | null;
  undo: () => void;
  redo: () => void;
  hasAnnotations: () => boolean;
  isDrawingLinearOrText: () => boolean;
  clearSelection: () => void;
  deleteSelected: () => boolean;
  applySelectedElementStyle: (patch: Partial<AnnotationStyle>) => void;
}

interface SketchCanvasProps {
  activeTool: AnnotationTool | null;
  style: AnnotationStyle;
  bgImage: HTMLImageElement | null;
  meta: CaptureMeta;
  selectionRect: Rect;
  nextStepNumber: number;
  onStepPlaced: () => void;
  onStickyCreated?: () => void;
  onElementSelectionChange?: (
    kind: AnnotationTool | null,
    stylePatch?: Partial<AnnotationStyle>
  ) => void;
}

function generateMosaicDataUrl(
  bgImage: HTMLImageElement,
  meta: CaptureMeta,
  selectionRect: Rect,
  localRect: Rect,
  blockSize: number,
  pattern: MosaicPattern = "pixel"
): string | null {
  if (!bgImage.complete || bgImage.naturalWidth === 0) return null;

  const scaleX = meta.width / Math.max(1, meta.logicalWidth);
  const scaleY = meta.height / Math.max(1, meta.logicalHeight);

  const srcX = Math.max(0, Math.round((selectionRect.x + localRect.x) * scaleX));
  const srcY = Math.max(0, Math.round((selectionRect.y + localRect.y) * scaleY));
  const srcW = Math.max(1, Math.min(meta.width - srcX, Math.round(localRect.width * scaleX)));
  const srcH = Math.max(1, Math.min(meta.height - srcY, Math.round(localRect.height * scaleY)));

  const physBlock = Math.max(6, Math.round(blockSize * scaleX));

  const outCanvas = document.createElement("canvas");
  outCanvas.width = srcW;
  outCanvas.height = srcH;
  const oCtx = outCanvas.getContext("2d");
  if (!oCtx) return null;

  if (pattern === "pixel") {
    const smallW = Math.max(1, Math.round(srcW / physBlock));
    const smallH = Math.max(1, Math.round(srcH / physBlock));

    const smallCanvas = document.createElement("canvas");
    smallCanvas.width = smallW;
    smallCanvas.height = smallH;
    const sCtx = smallCanvas.getContext("2d");
    if (!sCtx) return null;
    sCtx.imageSmoothingEnabled = true;
    sCtx.drawImage(bgImage, srcX, srcY, srcW, srcH, 0, 0, smallW, smallH);

    oCtx.imageSmoothingEnabled = false;
    oCtx.drawImage(smallCanvas, 0, 0, smallW, smallH, 0, 0, srcW, srcH);
    return outCanvas.toDataURL("image/png");
  }

  if (pattern === "zebra") {
    oCtx.fillStyle = "#faf9f5";
    oCtx.fillRect(0, 0, srcW, srcH);
    const stripePitch = Math.max(14, Math.round(physBlock * 1.45));
    const stripeWidth = Math.max(5, Math.round(stripePitch * 0.44));
    oCtx.fillStyle = "#2b2d35";
    oCtx.save();
    oCtx.translate(srcW / 2, srcH / 2);
    oCtx.rotate(-Math.PI / 6);
    const diag = Math.hypot(srcW, srcH) + stripePitch * 2;
    for (let x = -diag / 2; x < diag / 2; x += stripePitch) {
      oCtx.beginPath();
      oCtx.moveTo(x, -diag / 2);
      for (let y = -diag / 2; y <= diag / 2; y += stripePitch) {
        const wave = Math.sin(y / (stripePitch * 0.9) + x * 0.05) * (stripeWidth * 0.28);
        oCtx.lineTo(x + wave, y);
      }
      for (let y = diag / 2; y >= -diag / 2; y -= stripePitch) {
        const wave = Math.sin(y / (stripePitch * 0.9) + x * 0.05) * (stripeWidth * 0.28);
        oCtx.lineTo(x + stripeWidth + wave, y);
      }
      oCtx.closePath();
      oCtx.fill();
    }
    oCtx.restore();
    return outCanvas.toDataURL("image/png");
  }

  if (pattern === "mushroom") {
    // Creamy butter-yellow background with cute little mushrooms & warm polka dots
    oCtx.fillStyle = "#fff4bf";
    oCtx.fillRect(0, 0, srcW, srcH);
    const cell = Math.max(24, Math.round(physBlock * 2.1));
    const rows = Math.ceil(srcH / cell) + 1;
    const cols = Math.ceil(srcW / cell) + 1;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const offsetX = r % 2 === 1 ? cell * 0.5 : 0;
        const cx = c * cell + offsetX + cell * 0.25;
        const cy = r * cell + cell * 0.5;
        if ((r + c) % 2 === 0) {
          // Cute little mushroom icon
          const capR = cell * 0.26;
          // Stem
          oCtx.fillStyle = "#ffe8a3";
          oCtx.strokeStyle = "#d99126";
          oCtx.lineWidth = Math.max(1.2, cell * 0.045);
          oCtx.beginPath();
          oCtx.roundRect(cx - capR * 0.36, cy - capR * 0.05, capR * 0.72, capR * 0.85, capR * 0.22);
          oCtx.fill();
          oCtx.stroke();
          // Mushroom cap
          oCtx.fillStyle = "#f59f00";
          oCtx.beginPath();
          oCtx.arc(cx, cy, capR, Math.PI, 0, false);
          oCtx.quadraticCurveTo(cx + capR, cy + capR * 0.16, cx, cy + capR * 0.14);
          oCtx.quadraticCurveTo(cx - capR, cy + capR * 0.16, cx - capR, cy);
          oCtx.closePath();
          oCtx.fill();
          oCtx.stroke();
          // Tiny cream spots on the cap
          oCtx.fillStyle = "#fff9db";
          oCtx.beginPath();
          oCtx.arc(cx - capR * 0.36, cy - capR * 0.34, capR * 0.16, 0, Math.PI * 2);
          oCtx.arc(cx + capR * 0.3, cy - capR * 0.44, capR * 0.13, 0, Math.PI * 2);
          oCtx.arc(cx + capR * 0.06, cy - capR * 0.18, capR * 0.1, 0, Math.PI * 2);
          oCtx.fill();
        } else {
          // Warm golden polka dots
          oCtx.fillStyle = "#ffd43b";
          oCtx.beginPath();
          oCtx.arc(cx, cy, cell * 0.15, 0, Math.PI * 2);
          oCtx.fill();
          oCtx.fillStyle = "#fcc419";
          oCtx.beginPath();
          oCtx.arc(cx + cell * 0.24, cy - cell * 0.22, cell * 0.08, 0, Math.PI * 2);
          oCtx.fill();
        }
      }
    }
    return outCanvas.toDataURL("image/png");
  }

  if (pattern === "confetti") {
    oCtx.fillStyle = "#fdfbf7";
    oCtx.fillRect(0, 0, srcW, srcH);
    const colors = ["#ff8787", "#ffd43b", "#69db7c", "#74c0fc", "#b197fc", "#ffa8a8", "#66d9e8"];
    const step = Math.max(14, Math.round(physBlock * 1.25));
    let seed = 42;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let y = step * 0.3; y < srcH + step; y += step) {
      for (let x = step * 0.3; x < srcW + step; x += step) {
        const jx = x + (rand() - 0.5) * step * 0.65;
        const jy = y + (rand() - 0.5) * step * 0.65;
        const color = colors[Math.floor(rand() * colors.length)];
        oCtx.fillStyle = color;
        oCtx.save();
        oCtx.translate(jx, jy);
        oCtx.rotate(rand() * Math.PI);
        if (rand() > 0.45) {
          // Cute pill sprinkle
          const rw = step * 0.46;
          const rh = step * 0.22;
          oCtx.beginPath();
          oCtx.roundRect(-rw / 2, -rh / 2, rw, rh, rh / 2);
          oCtx.fill();
        } else {
          // Cute pastel dot
          oCtx.beginPath();
          oCtx.arc(0, 0, step * 0.18, 0, Math.PI * 2);
          oCtx.fill();
        }
        oCtx.restore();
      }
    }
    return outCanvas.toDataURL("image/png");
  }

  // "hatch": Excalidraw sketchy diagonal cross-hatch
  oCtx.fillStyle = "#f5f3ff";
  oCtx.fillRect(0, 0, srcW, srcH);
  const gap = Math.max(10, Math.round(physBlock * 0.95));
  oCtx.strokeStyle = "#9b8afb";
  oCtx.lineWidth = Math.max(1.6, gap * 0.14);
  oCtx.lineCap = "round";
  const maxDim = srcW + srcH;
  for (let i = -srcH; i < maxDim; i += gap) {
    oCtx.beginPath();
    oCtx.moveTo(i, 0);
    oCtx.lineTo(i + srcH, srcH);
    oCtx.stroke();
  }
  oCtx.strokeStyle = "rgba(155, 138, 251, 0.42)";
  for (let i = -srcH; i < maxDim; i += gap * 2) {
    oCtx.beginPath();
    oCtx.moveTo(i + srcH, 0);
    oCtx.lineTo(i, srcH);
    oCtx.stroke();
  }
  return outCanvas.toDataURL("image/png");
}

export const SketchCanvas = forwardRef<SketchCanvasHandle, SketchCanvasProps>(
  (
    {
      activeTool,
      style,
      bgImage,
      meta,
      selectionRect,
      nextStepNumber,
      onStepPlaced,
      onStickyCreated,
      onElementSelectionChange,
    },
    ref
  ) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
    const [mosaicDrag, setMosaicDrag] = useState<Rect | null>(null);
    const mosaicStartRef = useRef<{ x: number; y: number } | null>(null);
    const [stickyDrag, setStickyDrag] = useState<Rect | null>(null);
    const stickyStartRef = useRef<{ x: number; y: number } | null>(null);
    const [brushPos, setBrushPos] = useState<{ x: number; y: number } | null>(null);
    const shiftPressedRef = useRef<boolean>(false);
    // Store sticky note, step badge, and mosaic metadata outside Excalidraw's frozen objects
    const stickyMetaRef = useRef<
      Map<string, { aspectRatio: number; baseWidth: number; baseFontSize: number }>
    >(new Map());
    const stepIdsRef = useRef<Set<string>>(new Set());
    const mosaicMetaRef = useRef<
      Map<string, { pattern: MosaicPattern; blockSize: 8 | 14 | 22 }>
    >(new Map());
    const lastSelectionKeyRef = useRef<string>("");
    const resizeSyncRafRef = useRef<number | null>(null);
    const isSyncingStickyRef = useRef<boolean>(false);

    useEffect(() => {
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Shift") shiftPressedRef.current = true;
      };
      const onKeyUp = (e: KeyboardEvent) => {
        if (e.key === "Shift") shiftPressedRef.current = false;
      };
      window.addEventListener("keydown", onKeyDown);
      window.addEventListener("keyup", onKeyUp);
      return () => {
        window.removeEventListener("keydown", onKeyDown);
        window.removeEventListener("keyup", onKeyUp);
        if (resizeSyncRafRef.current !== null) {
          cancelAnimationFrame(resizeSyncRafRef.current);
        }
      };
    }, []);

    // Invert Shift behavior ONLY while actively resizing a sticky note,
    // and guarantee Excalidraw NEVER drags/resizes when no mouse button is pressed.
    useEffect(() => {
      let pointerDownActive = false;

      const handlePointerDownCapture = (e: PointerEvent) => {
        if (e.buttons > 0) {
          pointerDownActive = true;
        }
      };

      const handlePointerUpCapture = () => {
        pointerDownActive = false;
      };

      const handlePointerMoveCapture = (e: PointerEvent) => {
        if (!api) return;
        const appState = api.getAppState() as any;

        // Safety guard: if no mouse button is pressed (`e.buttons === 0`) yet a pointerdown
        // never received its matching pointerup (e.g. clicking outside a sticky note's textarea
        // while it unmounts on blur), dispatch `pointerup` on `window` in capture phase BEFORE
        // Excalidraw's bubble-phase `window` pointermove listener can drag the element by even 1px.
        if (e.buttons === 0) {
          if (
            pointerDownActive ||
            appState?.selectedElementsAreBeingDragged ||
            appState?.resizingElement
          ) {
            pointerDownActive = false;
            window.dispatchEvent(
              new PointerEvent("pointerup", {
                bubbles: true,
                cancelable: true,
                clientX: e.clientX,
                clientY: e.clientY,
                pointerId: e.pointerId,
                pointerType: e.pointerType,
                button: 0,
                buttons: 0,
              })
            );
          }
          return;
        }

        // Never interfere while editing text or dragging/moving elements
        if (appState?.editingTextElement || appState?.selectedElementsAreBeingDragged) return;
        const resizing = appState?.resizingElement;
        if (!resizing || !stickyMetaRef.current.has(resizing.id)) return;

        const realShift = shiftPressedRef.current;
        try {
          Object.defineProperty(e, "shiftKey", {
            value: !realShift,
            configurable: true,
          });
        } catch {
          // Ignore if platform marks property non-configurable
        }
      };

      const handleWindowBlur = () => {
        pointerDownActive = false;
        stickyStartRef.current = null;
        mosaicStartRef.current = null;
        setStickyDrag(null);
        setMosaicDrag(null);
      };

      window.addEventListener("pointerdown", handlePointerDownCapture, true);
      window.addEventListener("pointerup", handlePointerUpCapture, true);
      window.addEventListener("pointercancel", handlePointerUpCapture, true);
      window.addEventListener("pointermove", handlePointerMoveCapture, true);
      window.addEventListener("blur", handleWindowBlur);
      return () => {
        window.removeEventListener("pointerdown", handlePointerDownCapture, true);
        window.removeEventListener("pointerup", handlePointerUpCapture, true);
        window.removeEventListener("pointercancel", handlePointerUpCapture, true);
        window.removeEventListener("pointermove", handlePointerMoveCapture, true);
        window.removeEventListener("blur", handleWindowBlur);
      };
    }, [api]);

    const dispatchHistoryShortcut = (isRedo: boolean) => {
      const target =
        containerRef.current?.querySelector<HTMLElement>(".excalidraw") ??
        containerRef.current ??
        document.body;
      const isMac = navigator.platform.toUpperCase().includes("MAC");
      const evt = new KeyboardEvent("keydown", {
        key: "z",
        code: "KeyZ",
        metaKey: isMac,
        ctrlKey: !isMac,
        shiftKey: isRedo,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(evt);
    };

    useImperativeHandle(
      ref,
      () => ({
        getApi: () => api,
        undo: () => dispatchHistoryShortcut(false),
        redo: () => dispatchHistoryShortcut(true),
        hasAnnotations: () => {
          if (!api) return false;
          return api.getSceneElements().some((el) => !el.isDeleted);
        },
        isDrawingLinearOrText: () => {
          if (!api) return false;
          const st = api.getAppState() as any;
          return Boolean(st?.editingTextElement || st?.editingLinearElement || st?.newElement);
        },
        clearSelection: () => {
          if (!api) return;
          api.updateScene({
            appState: {
              selectedElementIds: {},
              selectedGroupIds: {},
            },
          });
          api.setActiveTool({ type: "selection", locked: false });
        },
        deleteSelected: () => {
          if (!api) return false;
          const appState = api.getAppState() as any;
          if (appState?.editingTextElement) return false;

          const selectedIds = new Set(
            Object.keys(appState?.selectedElementIds || {}).filter(
              (id) => appState.selectedElementIds[id]
            )
          );
          if (selectedIds.size === 0) return false;

          const sceneEls = api.getSceneElements();
          // Also delete bound text belonging to any selected container (sticky notes, step badges, shapes)
          for (const el of sceneEls as any[]) {
            if (!el.isDeleted && el.containerId && selectedIds.has(el.containerId)) {
              selectedIds.add(el.id);
            }
          }

          let removed = false;
          const nextElements = sceneEls.map((el: any) => {
            if (!el.isDeleted && selectedIds.has(el.id)) {
              removed = true;
              return { ...el, isDeleted: true };
            }
            return el;
          });

          if (!removed) return false;

          api.updateScene({
            elements: nextElements,
            appState: {
              selectedElementIds: {},
              selectedGroupIds: {},
            },
            captureUpdate: CaptureUpdateAction.IMMEDIATELY,
          });
          return true;
        },
        applySelectedElementStyle: (patch) => {
          if (!api) return;
          const sceneEls = api.getSceneElements();
          const appState = api.getAppState();
          const selectedIds = Object.keys(appState.selectedElementIds || {}).filter(
            (id) => appState.selectedElementIds[id]
          );
          if (selectedIds.length === 0) return;

          const stickyIds = new Set<string>();
          const stepIds = new Set<string>();
          const directIds = new Set<string>();

          for (const id of selectedIds) {
            if (stickyMetaRef.current.has(id)) {
              stickyIds.add(id);
            } else if (stepIdsRef.current.has(id)) {
              stepIds.add(id);
            } else {
              const el = sceneEls.find((e) => e.id === id && !e.isDeleted) as any;
              if (el?.containerId && stickyMetaRef.current.has(el.containerId)) {
                stickyIds.add(el.containerId);
              } else if (el?.containerId && stepIdsRef.current.has(el.containerId)) {
                stepIds.add(el.containerId);
              } else {
                directIds.add(id);
              }
            }
          }

          const newFiles: Array<{
            id: any;
            dataURL: any;
            mimeType: "image/png";
            created: number;
          }> = [];
          let changed = false;

          const nextElements = sceneEls.map((el: any) => {
            if (el.isDeleted) return el;

            // 1. Sticky note card background
            if (stickyIds.has(el.id) && patch.backgroundColor) {
              changed = true;
              return { ...el, backgroundColor: patch.backgroundColor };
            }
            // 2. Sticky note bound text color
            if (
              el.type === "text" &&
              el.containerId &&
              stickyIds.has(el.containerId) &&
              patch.strokeColor
            ) {
              changed = true;
              return { ...el, strokeColor: patch.strokeColor };
            }

            // 3. Step badge circle color
            if (stepIds.has(el.id) && patch.strokeColor) {
              changed = true;
              return {
                ...el,
                strokeColor: patch.strokeColor,
                backgroundColor: patch.strokeColor,
              };
            }
            // 4. Step badge bound number contrast color
            if (
              el.type === "text" &&
              el.containerId &&
              stepIds.has(el.containerId) &&
              patch.strokeColor
            ) {
              const lower = patch.strokeColor.toLowerCase();
              const contrast =
                lower === "#ffffff" || lower === "#ffd43b" || lower === "#d0bfff"
                  ? "#1e1e1e"
                  : "#ffffff";
              changed = true;
              return { ...el, strokeColor: contrast };
            }

            // 5. Directly selected elements (shapes, arrows, lines, pen, highlighter, text, mosaic)
            if (directIds.has(el.id)) {
              // Mosaic image re-generation with new pattern or blockSize
              if (
                el.type === "image" &&
                (patch.mosaicPattern !== undefined || patch.mosaicBlockSize !== undefined) &&
                bgImage
              ) {
                const prevMeta = mosaicMetaRef.current.get(el.id) ?? {
                  pattern: style.mosaicPattern,
                  blockSize: style.mosaicBlockSize,
                };
                const nextPattern = patch.mosaicPattern ?? prevMeta.pattern;
                const nextBlockSize = patch.mosaicBlockSize ?? prevMeta.blockSize;
                const dataURL = generateMosaicDataUrl(
                  bgImage,
                  meta,
                  selectionRect,
                  {
                    x: el.x,
                    y: el.y,
                    width: Math.max(4, el.width),
                    height: Math.max(4, el.height),
                  },
                  nextBlockSize,
                  nextPattern
                );
                if (dataURL) {
                  const fileId = `mosaic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` as any;
                  newFiles.push({
                    id: fileId,
                    dataURL: dataURL as any,
                    mimeType: "image/png",
                    created: Date.now(),
                  });
                  mosaicMetaRef.current.set(el.id, {
                    pattern: nextPattern,
                    blockSize: nextBlockSize,
                  });
                  changed = true;
                  return { ...el, fileId, status: "saved" };
                }
                return el;
              }

              // Standard vector / text / highlighter elements
              const isHighlighterEl = el.type === "freedraw" && (el.opacity ?? 100) < 80;
              let nextEl = el;
              if (patch.strokeColor) {
                nextEl = { ...nextEl, strokeColor: patch.strokeColor };
                changed = true;
              }
              if (patch.strokeWidth !== undefined && el.type !== "text" && el.type !== "image") {
                const targetWidth = isHighlighterEl
                  ? patch.strokeWidth === 1
                    ? 2
                    : patch.strokeWidth === 2
                      ? 4
                      : 8
                  : patch.strokeWidth;
                nextEl = { ...nextEl, strokeWidth: targetWidth };
                changed = true;
              }
              return nextEl;
            }

            return el;
          });

          if (newFiles.length > 0) {
            api.addFiles(newFiles);
          }

          if (changed || patch.strokeColor) {
            api.updateScene({
              elements: changed ? nextElements : undefined,
              appState: patch.strokeColor
                ? { currentItemStrokeColor: patch.strokeColor }
                : undefined,
              captureUpdate: changed
                ? CaptureUpdateAction.IMMEDIATELY
                : CaptureUpdateAction.NEVER,
            });
          }
        },
      }),
      [api, bgImage, meta, selectionRect, style.mosaicPattern, style.mosaicBlockSize]
    );

    // Sync active tool & hand-drawn style whenever toolbar state changes
    useEffect(() => {
      if (!api || !activeTool) return;

      if (activeTool === "selection") {
        if (api.getAppState().activeTool.type !== "selection") {
          api.setActiveTool({ type: "selection", locked: false });
        }
        return;
      }

      // Custom overlay tools (step / mosaic / sticky) handle their own pointer events
      if (activeTool === "step" || activeTool === "mosaic" || activeTool === "sticky") {
        api.updateScene({
          appState: {
            currentItemStrokeColor: style.strokeColor,
            currentItemFontFamily: 5,
            currentItemFontSize: 20,
          },
        });
        api.setActiveTool({ type: "selection", locked: false });
        return;
      }

      const isHighlighter = activeTool === "highlighter";
      const excalidrawTool = isHighlighter ? "freedraw" : activeTool;

      const highlighterWidth =
        style.strokeWidth === 1 ? 2 : style.strokeWidth === 2 ? 4 : 8;

      api.updateScene({
        appState: {
          viewBackgroundColor: "transparent",
          currentItemStrokeColor: style.strokeColor,
          currentItemBackgroundColor: "transparent",
          currentItemFillStyle: "solid",
          currentItemStrokeWidth: isHighlighter
            ? highlighterWidth
            : style.strokeWidth,
          currentItemRoughness: 1,
          currentItemOpacity: isHighlighter ? 42 : 100,
          currentItemFontFamily: 5, // Excalifont (hand-drawn) with Xiaolai CJK fallback
          currentItemFontSize: 20,
          currentItemRoundness: "round",
          scrollX: 0,
          scrollY: 0,
        },
      });

      api.setActiveTool({
        type: excalidrawTool,
        locked: true,
      });
    }, [api, activeTool, style]);

    // Refresh Excalidraw's cached container offsets whenever the selection box moves or resizes
    useEffect(() => {
      if (!api) return;
      api.refresh();
      const raf = requestAnimationFrame(() => {
        api.refresh();
      });
      return () => cancelAnimationFrame(raf);
    }, [
      api,
      selectionRect.x,
      selectionRect.y,
      selectionRect.width,
      selectionRect.height,
      activeTool,
    ]);

    // Lock zoom and pan so annotations stay 1:1 aligned with the screenshot region
    useEffect(() => {
      const el = containerRef.current;
      if (!el) return;
      const blockWheel = (e: WheelEvent) => {
        e.preventDefault();
        e.stopPropagation();
      };
      el.addEventListener("wheel", blockWheel, { passive: false, capture: true });
      return () => {
        el.removeEventListener("wheel", blockWheel, { capture: true });
      };
    }, []);

    // Custom tool: place auto-incrementing hand-drawn step badge
    const handleStepPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !api || !containerRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const localX = e.clientX - bounds.left;
      const localY = e.clientY - bounds.top;

      const stepText = String(nextStepNumber);
      // Ellipse inner text box is ~0.707 * width; size generously so 2-3 digit numbers never wrap vertically
      const badgeW = nextStepNumber >= 100 ? 54 : nextStepNumber >= 10 ? 46 : 34;
      const badgeH = nextStepNumber >= 100 ? 44 : nextStepNumber >= 10 ? 40 : 34;
      const fontSize = nextStepNumber >= 100 ? 13 : nextStepNumber >= 10 ? 15 : 16;
      const lowerStroke = style.strokeColor.toLowerCase();
      const textColor =
        lowerStroke === "#ffffff" ||
        lowerStroke === "#ffd43b" ||
        lowerStroke === "#d0bfff"
          ? "#1e1e1e"
          : "#ffffff";

      const created = convertToExcalidrawElements([
        {
          type: "ellipse",
          x: localX - badgeW / 2,
          y: localY - badgeH / 2,
          width: badgeW,
          height: badgeH,
          strokeColor: style.strokeColor,
          backgroundColor: style.strokeColor,
          fillStyle: "solid",
          strokeWidth: 2,
          roughness: 1,
          label: {
            text: stepText,
            fontFamily: 5,
            fontSize,
            strokeColor: textColor,
          },
        },
      ]);

      if (created[0]) {
        stepIdsRef.current.add(created[0].id);
      }

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      onStepPlaced();
    };

    // Custom tool: drag to insert mosaic / cute pattern image element into Excalidraw history
    const handleMosaicPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !containerRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const bounds = containerRef.current.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      mosaicStartRef.current = { x, y };
      setMosaicDrag({ x, y, width: 0, height: 0 });
    };

    const handleMosaicPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!mosaicStartRef.current || !containerRef.current) return;
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const cx = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
      const cy = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));
      const start = mosaicStartRef.current;
      setMosaicDrag({
        x: Math.min(start.x, cx),
        y: Math.min(start.y, cy),
        width: Math.abs(cx - start.x),
        height: Math.abs(cy - start.y),
      });
    };

    const handleMosaicPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const drag = mosaicDrag;
      mosaicStartRef.current = null;
      setMosaicDrag(null);

      if (!drag || drag.width < 6 || drag.height < 6 || !api || !bgImage) {
        return;
      }

      const dataURL = generateMosaicDataUrl(
        bgImage,
        meta,
        selectionRect,
        drag,
        style.mosaicBlockSize,
        style.mosaicPattern
      );
      if (!dataURL) return;

      const fileId = `mosaic-${Date.now()}-${Math.random().toString(36).slice(2, 8)}` as any;
      api.addFiles([
        {
          id: fileId,
          dataURL: dataURL as any,
          mimeType: "image/png",
          created: Date.now(),
        },
      ]);

      const created = convertToExcalidrawElements([
        {
          type: "image",
          x: drag.x,
          y: drag.y,
          width: drag.width,
          height: drag.height,
          fileId,
          status: "saved",
        } as any,
      ]);

      if (created[0]) {
        mosaicMetaRef.current.set(created[0].id, {
          pattern: style.mosaicPattern,
          blockSize: style.mosaicBlockSize,
        });
      }

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    };

    // Custom tool: borderless sharp-corner paper sticky note with soft drop shadow
    const handleStickyPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !containerRef.current) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const bounds = containerRef.current.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      stickyStartRef.current = { x, y };
      setStickyDrag({ x, y, width: 0, height: 0 });
    };

    const handleStickyPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
      if (!stickyStartRef.current || !containerRef.current) return;
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const cx = Math.max(0, Math.min(bounds.width, e.clientX - bounds.left));
      const cy = Math.max(0, Math.min(bounds.height, e.clientY - bounds.top));
      const start = stickyStartRef.current;
      setStickyDrag({
        x: Math.min(start.x, cx),
        y: Math.min(start.y, cy),
        width: Math.abs(cx - start.x),
        height: Math.abs(cy - start.y),
      });
    };

    const handleStickyPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
      const drag = stickyDrag;
      const start = stickyStartRef.current;
      stickyStartRef.current = null;
      setStickyDrag(null);

      if (!api || !start) return;

      // Single click creates a crisp 160x140 square sticky note; drag uses custom rectangle
      const isClick = !drag || (drag.width < 16 && drag.height < 16);
      const x = isClick ? Math.max(0, start.x - 80) : drag.x;
      const y = isClick ? Math.max(0, start.y - 70) : drag.y;
      const w = isClick ? 160 : Math.max(40, drag.width);
      const h = isClick ? 140 : Math.max(36, drag.height);

      const bgColor =
        style.backgroundColor && style.backgroundColor !== "transparent"
          ? style.backgroundColor
          : "#fff3bf";

      // Single pure borderless sharp-corner rectangle:
      // 4 corners & edges align 100% with Excalidraw resize handles and support free resizing.
      // Soft paper shadow is rendered cleanly via canvas drop-shadow & export compositing.
      const created = convertToExcalidrawElements([
        {
          type: "rectangle",
          x,
          y,
          width: w,
          height: h,
          strokeColor: "transparent",
          backgroundColor: bgColor,
          fillStyle: "solid",
          strokeWidth: 0,
          roughness: 0,
          opacity: 100,
          roundness: null,
        } as any,
      ]);

      const stickyEl = created[0];
      if (stickyEl) {
        stickyMetaRef.current.set(stickyEl.id, {
          aspectRatio: w / Math.max(1, h),
          baseWidth: w,
          baseFontSize: 20,
        });
      }

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        appState: {
          currentItemStrokeColor: style.strokeColor,
          selectedElementIds: stickyEl ? { [stickyEl.id]: true } : {},
        },
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });

      onStickyCreated?.();
    };

    const interactive = activeTool !== null;
    const isCustomTool =
      activeTool === "step" || activeTool === "mosaic" || activeTool === "sticky";
    const showBrushCursor =
      activeTool === "highlighter" || activeTool === "freedraw";

    // Excalidraw freedraw renders stroke diameter at ~4.2x of strokeWidth
    const effectiveStrokeWidth =
      activeTool === "highlighter"
        ? style.strokeWidth === 1
          ? 2
          : style.strokeWidth === 2
            ? 4
            : 8
        : style.strokeWidth;
    const brushDiameter = Math.max(6, Math.round(effectiveStrokeWidth * 4.2));

    const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!showBrushCursor || !containerRef.current) return;
      const bounds = containerRef.current.getBoundingClientRect();
      setBrushPos({
        x: e.clientX - bounds.left,
        y: e.clientY - bounds.top,
      });
    };

    return (
      <div
        ref={containerRef}
        className={`sketch-canvas-host ${interactive ? "sketch-canvas-host--active" : ""} ${
          showBrushCursor ? "sketch-canvas-host--brush" : ""
        }`}
        onMouseMove={handleCanvasMouseMove}
        onMouseLeave={() => setBrushPos(null)}
        onPointerDown={(e) => {
          if (interactive) {
            e.stopPropagation();
          }
        }}
        onMouseDown={(e) => {
          if (interactive) {
            e.stopPropagation();
          }
        }}
        onDoubleClick={(e) => {
          if (interactive) {
            e.stopPropagation();
          }
        }}
      >
        <Excalidraw
          excalidrawAPI={(instance) => setApi(instance)}
          onChange={(elements, appState) => {
            if (isSyncingStickyRef.current || !api) return;

            // Track currently selected element kind & style for live secondary-toolbar editing
            if (onElementSelectionChange) {
              const selectedIds = Object.keys(appState.selectedElementIds || {}).filter(
                (id) => appState.selectedElementIds[id]
              );
              const primaryId = selectedIds[0] ?? "";
              if (primaryId !== lastSelectionKeyRef.current) {
                lastSelectionKeyRef.current = primaryId;
                if (!primaryId) {
                  onElementSelectionChange(null);
                } else {
                  const primaryEl = elements.find(
                    (e) => e.id === primaryId && !e.isDeleted
                  ) as any;

                  if (!primaryEl) {
                    onElementSelectionChange(null);
                  } else if (
                    stickyMetaRef.current.has(primaryEl.id) ||
                    (primaryEl.containerId && stickyMetaRef.current.has(primaryEl.containerId))
                  ) {
                    const stickyId = stickyMetaRef.current.has(primaryEl.id)
                      ? primaryEl.id
                      : primaryEl.containerId;
                    const rectEl = elements.find(
                      (e) => e.id === stickyId && !e.isDeleted
                    ) as any;
                    const boundText = elements.find(
                      (e: any) =>
                        e.type === "text" && e.containerId === stickyId && !e.isDeleted
                    ) as any;
                    onElementSelectionChange("sticky", {
                      backgroundColor: rectEl?.backgroundColor,
                      strokeColor: boundText?.strokeColor,
                    });
                  } else if (
                    stepIdsRef.current.has(primaryEl.id) ||
                    (primaryEl.containerId && stepIdsRef.current.has(primaryEl.containerId))
                  ) {
                    const stepId = stepIdsRef.current.has(primaryEl.id)
                      ? primaryEl.id
                      : primaryEl.containerId;
                    const badgeEl = elements.find(
                      (e) => e.id === stepId && !e.isDeleted
                    ) as any;
                    onElementSelectionChange("step", {
                      strokeColor: badgeEl?.backgroundColor || badgeEl?.strokeColor,
                    });
                  } else if (primaryEl.type === "image") {
                    const mMeta = mosaicMetaRef.current.get(primaryEl.id);
                    onElementSelectionChange("mosaic", {
                      mosaicPattern: mMeta?.pattern,
                      mosaicBlockSize: mMeta?.blockSize,
                    });
                  } else if (
                    primaryEl.type === "freedraw" &&
                    (primaryEl.opacity ?? 100) < 80
                  ) {
                    const normalizedWidth: 1 | 2 | 4 =
                      primaryEl.strokeWidth <= 2 ? 1 : primaryEl.strokeWidth <= 4 ? 2 : 4;
                    onElementSelectionChange("highlighter", {
                      strokeColor: primaryEl.strokeColor,
                      strokeWidth: normalizedWidth,
                    });
                  } else if (primaryEl.type === "text") {
                    onElementSelectionChange("text", {
                      strokeColor: primaryEl.strokeColor,
                    });
                  } else if (
                    primaryEl.type === "rectangle" ||
                    primaryEl.type === "ellipse" ||
                    primaryEl.type === "arrow" ||
                    primaryEl.type === "line" ||
                    primaryEl.type === "freedraw"
                  ) {
                    const normalizedWidth: 1 | 2 | 4 =
                      primaryEl.strokeWidth <= 1 ? 1 : primaryEl.strokeWidth <= 2 ? 2 : 4;
                    onElementSelectionChange(primaryEl.type as AnnotationTool, {
                      strokeColor: primaryEl.strokeColor,
                      strokeWidth: normalizedWidth,
                    });
                  } else {
                    onElementSelectionChange(null);
                  }
                }
              }
            }

            if (
              (appState as any).editingTextElement ||
              (appState as any).selectedElementsAreBeingDragged
            ) {
              return;
            }

            const resizing = appState.resizingElement as any;
            if (!resizing) return;

            const stickyMeta = stickyMetaRef.current.get(resizing.id);
            if (!stickyMeta) return;

            const currentW = Math.max(20, resizing.width);
            const currentH = Math.max(20, resizing.height);

            // Holding Shift: free width/height resizing -> record updated base metrics
            if (shiftPressedRef.current) {
              const sceneEls = api.getSceneElements();
              const boundText = sceneEls.find(
                (el: any) => el.type === "text" && el.containerId === resizing.id && !el.isDeleted
              ) as any;
              stickyMetaRef.current.set(resizing.id, {
                aspectRatio: currentW / currentH,
                baseWidth: currentW,
                baseFontSize: boundText?.fontSize ?? stickyMeta.baseFontSize,
              });
              return;
            }

            // Without Shift: Excalidraw natively scales the sticky rectangle proportionally;
            // we only smoothly sync the bound text's fontSize (never fighting Excalidraw over height).
            if (resizeSyncRafRef.current !== null) return;
            const targetId = resizing.id;
            resizeSyncRafRef.current = requestAnimationFrame(() => {
              resizeSyncRafRef.current = null;
              if (!api || shiftPressedRef.current) return;

              const liveElements = api.getSceneElements();
              const liveRect = liveElements.find(
                (el) => el.id === targetId && !el.isDeleted
              ) as any;
              if (!liveRect) return;

              const latestMeta = stickyMetaRef.current.get(targetId);
              if (!latestMeta) return;

              const boundText = liveElements.find(
                (el: any) => el.type === "text" && el.containerId === targetId && !el.isDeleted
              ) as any;
              if (!boundText) return;

              const scale = liveRect.width / Math.max(1, latestMeta.baseWidth);
              const targetFontSize = Math.max(
                10,
                Math.min(72, Math.round(latestMeta.baseFontSize * scale))
              );
              if (Math.abs((boundText.fontSize ?? 20) - targetFontSize) < 1) return;

              isSyncingStickyRef.current = true;
              try {
                const nextElements = liveElements.map((el: any) =>
                  el.id === boundText.id ? { ...el, fontSize: targetFontSize } : el
                );
                api.updateScene({
                  elements: nextElements,
                  captureUpdate: CaptureUpdateAction.NEVER,
                });
              } finally {
                window.setTimeout(() => {
                  isSyncingStickyRef.current = false;
                }, 0);
              }
            });
          }}
          initialData={{
            elements: [],
            appState: {
              viewBackgroundColor: "transparent",
              currentItemStrokeColor: style.strokeColor,
              currentItemBackgroundColor: "transparent",
              currentItemStrokeWidth: style.strokeWidth,
              currentItemRoughness: style.roughness,
              currentItemFontFamily: 5,
              currentItemFontSize: 20,
              currentItemRoundness: "round",
              scrollX: 0,
              scrollY: 0,
            },
          }}
          UIOptions={{
            canvasActions: {
              changeViewBackgroundColor: false,
              clearCanvas: false,
              export: false,
              loadScene: false,
              saveToActiveFile: false,
              toggleTheme: false,
              saveAsImage: false,
            },
            tools: {
              image: false,
            },
          }}
          renderTopRightUI={() => null}
          theme="light"
          zenModeEnabled={true}
          gridModeEnabled={false}
          handleKeyboardGlobally={false}
        />

        {isCustomTool && activeTool === "step" && (
          <div
            className="custom-tool-layer custom-tool-layer--step"
            onPointerDown={handleStepPointerDown}
            onMouseDown={(e) => e.stopPropagation()}
          />
        )}

        {isCustomTool && activeTool === "mosaic" && (
          <div
            className="custom-tool-layer custom-tool-layer--mosaic"
            onPointerDown={handleMosaicPointerDown}
            onPointerMove={handleMosaicPointerMove}
            onPointerUp={handleMosaicPointerUp}
            onPointerCancel={handleMosaicPointerUp}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {mosaicDrag && mosaicDrag.width > 2 && mosaicDrag.height > 2 && (
              <div
                className="mosaic-preview"
                style={{
                  left: mosaicDrag.x,
                  top: mosaicDrag.y,
                  width: mosaicDrag.width,
                  height: mosaicDrag.height,
                }}
              />
            )}
          </div>
        )}
        {isCustomTool && activeTool === "sticky" && (
          <div
            className="custom-tool-layer custom-tool-layer--mosaic"
            onPointerDown={handleStickyPointerDown}
            onPointerMove={handleStickyPointerMove}
            onPointerUp={handleStickyPointerUp}
            onPointerCancel={handleStickyPointerUp}
            onMouseDown={(e) => e.stopPropagation()}
          >
            {stickyDrag && stickyDrag.width > 4 && stickyDrag.height > 4 && (
              <div
                className="sticky-preview"
                style={{
                  left: stickyDrag.x,
                  top: stickyDrag.y,
                  width: stickyDrag.width,
                  height: stickyDrag.height,
                  backgroundColor:
                    style.backgroundColor && style.backgroundColor !== "transparent"
                      ? style.backgroundColor
                      : "#fff3bf",
                }}
              />
            )}
          </div>
        )}

        {showBrushCursor && brushPos && (
          <div
            className="brush-cursor-preview"
            style={{
              left: brushPos.x,
              top: brushPos.y,
              width: brushDiameter,
              height: brushDiameter,
              backgroundColor:
                activeTool === "highlighter" ? style.strokeColor : "transparent",
              opacity: activeTool === "highlighter" ? 0.52 : 0.9,
              borderColor:
                activeTool === "highlighter"
                  ? "rgba(15, 23, 42, 0.45)"
                  : style.strokeColor,
            }}
          >
            <span className="brush-cursor-dot" />
          </div>
        )}
      </div>
    );
  }
);

SketchCanvas.displayName = "SketchCanvas";
