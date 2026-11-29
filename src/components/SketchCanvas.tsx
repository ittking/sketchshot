import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { AnnotationStyle, AnnotationTool } from "../types/capture";

export interface SketchCanvasHandle {
  getApi: () => ExcalidrawImperativeAPI | null;
  undo: () => void;
  redo: () => void;
  hasAnnotations: () => boolean;
}

interface SketchCanvasProps {
  activeTool: AnnotationTool | null;
  style: AnnotationStyle;
  onToolAutoReset?: () => void;
}

export const SketchCanvas = forwardRef<SketchCanvasHandle, SketchCanvasProps>(
  ({ activeTool, style }, ref) => {
    const containerRef = useRef<HTMLDivElement>(null);
    const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);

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

      const isHighlighter = activeTool === "highlighter";
      const isSticky = activeTool === "sticky";
      const excalidrawTool = isHighlighter
        ? "freedraw"
        : isSticky
          ? "rectangle"
          : activeTool;

      api.updateScene({
        appState: {
          viewBackgroundColor: "transparent",
          currentItemStrokeColor: style.strokeColor,
          currentItemBackgroundColor: isSticky ? style.backgroundColor : "transparent",
          currentItemFillStyle: "solid",
          currentItemStrokeWidth: isHighlighter ? 4 : isSticky ? 2 : style.strokeWidth,
          currentItemRoughness: isSticky ? 1 : style.roughness,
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

    const interactive = activeTool !== null;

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
      </div>
    );
  }
);

SketchCanvas.displayName = "SketchCanvas";
