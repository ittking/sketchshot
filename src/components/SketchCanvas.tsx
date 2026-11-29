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
  Rect,
} from "../types/capture";

export interface SketchCanvasHandle {
  getApi: () => ExcalidrawImperativeAPI | null;
  undo: () => void;
  redo: () => void;
  hasAnnotations: () => boolean;
  isDrawingLinearOrText: () => boolean;
  clearSelection: () => void;
}

interface SketchCanvasProps {
  activeTool: AnnotationTool | null;
  style: AnnotationStyle;
  bgImage: HTMLImageElement | null;
  meta: CaptureMeta;
  selectionRect: Rect;
  nextStepNumber: number;
  onStepPlaced: () => void;
}

function generateMosaicDataUrl(
  bgImage: HTMLImageElement,
  meta: CaptureMeta,
  selectionRect: Rect,
  localRect: Rect,
  blockSize: number
): string | null {
  if (!bgImage.complete || bgImage.naturalWidth === 0) return null;

  const scaleX = meta.width / Math.max(1, meta.logicalWidth);
  const scaleY = meta.height / Math.max(1, meta.logicalHeight);

  const srcX = Math.max(0, Math.round((selectionRect.x + localRect.x) * scaleX));
  const srcY = Math.max(0, Math.round((selectionRect.y + localRect.y) * scaleY));
  const srcW = Math.max(1, Math.min(meta.width - srcX, Math.round(localRect.width * scaleX)));
  const srcH = Math.max(1, Math.min(meta.height - srcY, Math.round(localRect.height * scaleY)));

  const physBlock = Math.max(4, Math.round(blockSize * scaleX));
  const smallW = Math.max(1, Math.round(srcW / physBlock));
  const smallH = Math.max(1, Math.round(srcH / physBlock));

  const smallCanvas = document.createElement("canvas");
  smallCanvas.width = smallW;
  smallCanvas.height = smallH;
  const sCtx = smallCanvas.getContext("2d");
  if (!sCtx) return null;
  sCtx.imageSmoothingEnabled = true;
  sCtx.drawImage(bgImage, srcX, srcY, srcW, srcH, 0, 0, smallW, smallH);

  const outCanvas = document.createElement("canvas");
  outCanvas.width = srcW;
  outCanvas.height = srcH;
  const oCtx = outCanvas.getContext("2d");
  if (!oCtx) return null;
  oCtx.imageSmoothingEnabled = false;
  oCtx.drawImage(smallCanvas, 0, 0, smallW, smallH, 0, 0, srcW, srcH);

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
    // Store sticky note aspect ratio & base font metrics outside Excalidraw's frozen objects
    const stickyMetaRef = useRef<
      Map<string, { aspectRatio: number; baseWidth: number; baseFontSize: number }>
    >(new Map());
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

    // Invert Shift behavior ONLY while actively resizing a sticky note (never while dragging/moving or editing text)
    useEffect(() => {
      const handlePointerMoveCapture = (e: PointerEvent) => {
        if (!api || e.buttons === 0) return;
        const appState = api.getAppState() as any;
        // Never interfere while editing text or dragging/moving elements
        if (appState?.editingTextElement || appState?.draggingElement) return;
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

      window.addEventListener("pointermove", handlePointerMoveCapture, true);
      return () => {
        window.removeEventListener("pointermove", handlePointerMoveCapture, true);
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
      }),
      [api]
    );

    // Sync active tool & hand-drawn style whenever toolbar state changes
    useEffect(() => {
      if (!api || !activeTool) return;

      // Custom overlay tools (step / mosaic / sticky) handle their own pointer events
      if (activeTool === "step" || activeTool === "mosaic" || activeTool === "sticky") {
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
        locked: excalidrawTool !== "selection",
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
    const handleStepClick = (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !api || !containerRef.current) return;
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const localX = e.clientX - bounds.left;
      const localY = e.clientY - bounds.top;

      const stepText = String(nextStepNumber);
      // Ellipse inner text box is ~0.707 * width; size generously so 2-3 digit numbers never wrap vertically
      const badgeW = nextStepNumber >= 100 ? 54 : nextStepNumber >= 10 ? 46 : 34;
      const badgeH = nextStepNumber >= 100 ? 44 : nextStepNumber >= 10 ? 40 : 34;
      const fontSize = nextStepNumber >= 100 ? 13 : nextStepNumber >= 10 ? 15 : 16;
      const textColor =
        style.strokeColor.toLowerCase() === "#ffffff" ? "#1e1e1e" : "#ffffff";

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

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
      onStepPlaced();
    };

    // Custom tool: drag to insert pixelated mosaic image element into Excalidraw history
    const handleMosaicMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !containerRef.current) return;
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      mosaicStartRef.current = { x, y };
      setMosaicDrag({ x, y, width: 0, height: 0 });
    };

    const handleMosaicMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!mosaicStartRef.current || !containerRef.current) return;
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

    const handleMosaicMouseUp = () => {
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
        style.mosaicBlockSize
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

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
    };

    // Custom tool: borderless sharp-corner paper sticky note with soft drop shadow
    const handleStickyMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
      if (e.button !== 0 || !containerRef.current) return;
      e.stopPropagation();
      const bounds = containerRef.current.getBoundingClientRect();
      const x = e.clientX - bounds.left;
      const y = e.clientY - bounds.top;
      stickyStartRef.current = { x, y };
      setStickyDrag({ x, y, width: 0, height: 0 });
    };

    const handleStickyMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
      if (!stickyStartRef.current || !containerRef.current) return;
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

    const handleStickyMouseUp = () => {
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

      if (created[0]) {
        stickyMetaRef.current.set(created[0].id, {
          aspectRatio: w / Math.max(1, h),
          baseWidth: w,
          baseFontSize: 20,
        });
      }

      api.updateScene({
        elements: [...api.getSceneElements(), ...created],
        captureUpdate: CaptureUpdateAction.IMMEDIATELY,
      });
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
          onChange={(_elements, appState) => {
            if (isSyncingStickyRef.current || !api) return;
            if ((appState as any).editingTextElement || (appState as any).draggingElement) {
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
            onMouseDown={handleStepClick}
          />
        )}

        {isCustomTool && activeTool === "mosaic" && (
          <div
            className="custom-tool-layer custom-tool-layer--mosaic"
            onMouseDown={handleMosaicMouseDown}
            onMouseMove={handleMosaicMouseMove}
            onMouseUp={handleMosaicMouseUp}
            onMouseLeave={handleMosaicMouseUp}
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
            onMouseDown={handleStickyMouseDown}
            onMouseMove={handleStickyMouseMove}
            onMouseUp={handleStickyMouseUp}
            onMouseLeave={handleStickyMouseUp}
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
