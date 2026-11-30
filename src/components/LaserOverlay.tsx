import React, { useEffect, useRef, useState } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { getMessages } from "../i18n";

interface LaserOverlayProps {
  imageSrc: string;
  onBackgroundLoad: (image: HTMLImageElement) => void;
  language: string;
  isActive: boolean;
  onRequestActivate: () => void;
  onCancel: () => Promise<void>;
}

export const LaserOverlay: React.FC<LaserOverlayProps> = ({
  imageSrc,
  onBackgroundLoad,
  language,
  isActive,
  onRequestActivate,
  onCancel,
}) => {
  const t = getMessages(language);
  const hostRef = useRef<HTMLDivElement>(null);
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null);
  const [showHint, setShowHint] = useState(true);

  // Auto-fade the tiny top hint pill after 2.2s so the screen stays 100% unobstructed
  useEffect(() => {
    setShowHint(true);
    const timer = window.setTimeout(() => setShowHint(false), 2200);
    return () => window.clearTimeout(timer);
  }, [imageSrc]);

  // Activate Excalidraw's native laser pointer tool and lock viewport 1:1
  useEffect(() => {
    if (!api) return;
    const activateLaser = () => {
      api.updateScene({
        appState: {
          viewBackgroundColor: "transparent",
          scrollX: 0,
          scrollY: 0,
        },
      });
      api.setActiveTool({ type: "laser", locked: true });
      api.refresh();
    };

    activateLaser();
    // Re-apply after Excalidraw's async initializeScene completes on mount
    const raf = requestAnimationFrame(activateLaser);
    const timer = window.setTimeout(activateLaser, 60);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, [api]);

  // Block wheel zooming/panning so the laser aligns 1:1 with the frozen screen
  useEffect(() => {
    const el = hostRef.current;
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

  // Esc exits laser mode immediately
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        void onCancel();
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [onCancel]);

  return (
    <div
      ref={hostRef}
      className="laser-root"
      onMouseEnter={() => {
        if (!isActive) onRequestActivate();
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        void onCancel();
      }}
    >
      <img
        className="capture-bg"
        src={imageSrc}
        onLoad={(event) => onBackgroundLoad(event.currentTarget)}
        crossOrigin="anonymous"
        alt=""
        draggable={false}
      />

      <div className="laser-canvas-host">
        <Excalidraw
          excalidrawAPI={(instance) => setApi(instance)}
          onChange={(_elements, appState) => {
            if (api && appState.activeTool.type !== "laser") {
              api.setActiveTool({ type: "laser", locked: true });
            }
          }}
          initialData={{
            elements: [],
            appState: {
              viewBackgroundColor: "transparent",
              activeTool: {
                type: "laser",
                customType: null,
                locked: true,
                lastActiveTool: null,
              },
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

      {isActive && (
        <div className={`laser-hint ${showHint ? "" : "laser-hint--hidden"}`}>
          <span className="laser-hint-dot" />
          <span>{t.laserHint}</span>
        </div>
      )}
    </div>
  );
};
