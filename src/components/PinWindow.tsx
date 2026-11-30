import React, { useEffect, useRef, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { Copy, Download, GripVertical, RotateCcw, X } from "lucide-react";
import { getMessages } from "../i18n";
import {
  closePinWindow,
  copyPinImage,
  savePinImage,
  sketchshotUrl,
} from "../lib/tauri-api";

interface PinWindowProps {
  pinId: number;
  initialWidth: number;
  initialHeight: number;
  language: string;
}

export const PinWindow: React.FC<PinWindowProps> = ({ pinId, language }) => {
  const t = getMessages(language);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [toastText, setToastText] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [hovered, setHovered] = useState(false);
  const [isPanning, setIsPanning] = useState(false);
  const panStartRef = useRef<{
    mouseX: number;
    mouseY: number;
    originX: number;
    originY: number;
  } | null>(null);

  const showToast = (msg: string) => {
    setToastText(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastText(null);
      toastTimerRef.current = null;
    }, 1200);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const handleClose = () => {
    void closePinWindow(pinId);
  };

  const handleCopy = async () => {
    try {
      await copyPinImage(pinId);
      showToast(t.pinCopied);
    } catch {
      // ignore
    }
  };

  const handleSave = async () => {
    try {
      const savedPath = await savePinImage(pinId);
      if (savedPath) {
        showToast(t.pinSaved);
      }
    } catch {
      // ignore
    }
  };

  const handleResetZoom = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  // Esc to close, Cmd+C to copy, Cmd+S to save, Cmd+0 to reset image zoom
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopy();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        void handleSave();
      } else if ((e.metaKey || e.ctrlKey) && e.key === "0") {
        e.preventDefault();
        handleResetZoom();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pinId, language]);

  // Smooth pan tracking when image is zoomed in
  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      const start = panStartRef.current;
      if (!start) return;
      setPan({
        x: start.originX + (e.clientX - start.mouseX),
        y: start.originY + (e.clientY - start.mouseY),
      });
    };

    const onMouseUp = () => {
      if (panStartRef.current) {
        panStartRef.current = null;
        setIsPanning(false);
      }
    };

    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    return () => {
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
    };
  }, []);

  // Mouse wheel / trackpad pinch zooms ONLY the image inside the pin window (window size stays unchanged)
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const intensity = e.ctrlKey ? 0.015 : 0.0025;
    const factor = Math.exp(-e.deltaY * intensity);
    setZoom((prev) => {
      const next = Math.max(0.25, Math.min(5.0, prev * factor));
      if (next <= 1.01) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;

    // When image is zoomed in (> 100%), dragging inside pans the image;
    // at <= 100% (or holding Cmd/Alt), dragging moves the pin window itself.
    if (zoom > 1.01 && !e.metaKey && !e.altKey) {
      panStartRef.current = {
        mouseX: e.clientX,
        mouseY: e.clientY,
        originX: pan.x,
        originY: pan.y,
      };
      setIsPanning(true);
      return;
    }

    void getCurrentWindow().startDragging();
  };

  const handleDragWindowMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    void getCurrentWindow().startDragging();
  };

  return (
    <div
      className={`pin-root ${isPanning ? "pin-root--panning" : ""}`}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onMouseDown={handleMouseDown}
      onWheel={handleWheel}
      onDoubleClick={handleClose}
      onContextMenu={(e) => {
        e.preventDefault();
        handleClose();
      }}
    >
      <div
        className="pin-stage"
        style={{
          transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
        }}
      >
        <img
          className="pin-image"
          src={sketchshotUrl(`/pin/${pinId}.png`)}
          alt=""
          draggable={false}
        />
      </div>

      {hovered && (
        <div
          className="pin-controls"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="pin-btn pin-btn--drag"
            title={t.pinDragTooltip}
            onMouseDown={handleDragWindowMouseDown}
          >
            <GripVertical size={14} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="pin-btn"
            title={t.pinResetZoomTooltip}
            onClick={handleResetZoom}
          >
            <RotateCcw size={13} strokeWidth={2} />
          </button>
          <div className="pin-divider" />
          <button
            type="button"
            className="pin-btn"
            title={t.pinCopyTooltip}
            onClick={() => void handleCopy()}
          >
            <Copy size={13} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="pin-btn"
            title={t.pinSaveTooltip}
            onClick={() => void handleSave()}
          >
            <Download size={13} strokeWidth={2} />
          </button>
          <button
            type="button"
            className="pin-btn pin-btn--close"
            title={t.pinCloseTooltip}
            onClick={handleClose}
          >
            <X size={14} strokeWidth={2} />
          </button>
        </div>
      )}

      {(hovered || Math.round(zoom * 100) !== 100) && (
        <div className="pin-zoom-badge">{Math.round(zoom * 100)}%</div>
      )}

      {toastText && <div className="pin-toast">{toastText}</div>}
    </div>
  );
};
