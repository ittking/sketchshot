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
      }),
      [api]
    );

    // Sync active tool & hand-drawn style whenever toolbar state changes
    useEffect(() => {
      if (!api || !activeTool) return;

      // Custom overlay tools (step / mosaic) handle their own pointer events
      if (activeTool === "step" || activeTool === "mosaic") {
        api.setActiveTool({ type: "selection", locked: false });
        return;
      }

      const isHighlighter = activeTool === "highlighter";
      const isSticky = activeTool === "sticky";
      const excalidrawTool = isHighlighter
        ? "freedraw"
        : isSticky
          ? "rectangle"
          : activeTool;

      const highlighterWidth =
        style.strokeWidth === 1 ? 2 : style.strokeWidth === 2 ? 4 : 8;

      api.updateScene({
        appState: {
          viewBackgroundColor: "transparent",
          currentItemStrokeColor: style.strokeColor,
          currentItemBackgroundColor: isSticky ? style.backgroundColor : "transparent",
          currentItemFillStyle: "solid",
          currentItemStrokeWidth: isHighlighter
            ? highlighterWidth
            : isSticky
              ? 2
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
        locked: excalidrawTool !== "selection" && excalidrawTool !== "text",
      });
    }, [api, activeTool, style]);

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

    const interactive = activeTool !== null;
    const isCustomTool = activeTool === "step" || activeTool === "mosaic";

    return (
      <div
        ref={containerRef}
        className={`sketch-canvas-host ${interactive ? "sketch-canvas-host--active" : ""}`}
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
      </div>
    );
  }
);

SketchCanvas.displayName = "SketchCanvas";
