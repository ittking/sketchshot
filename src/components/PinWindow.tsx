import React, { useEffect, useState } from "react";
import { getCurrentWindow, LogicalSize } from "@tauri-apps/api/window";
import { Copy, X } from "lucide-react";
import { closePinWindow, copyPinImage } from "../lib/tauri-api";

interface PinWindowProps {
  pinId: number;
  initialWidth: number;
  initialHeight: number;
}

export const PinWindow: React.FC<PinWindowProps> = ({
  pinId,
  initialWidth,
  initialHeight,
}) => {
  const [scale, setScale] = useState(1);
  const [copied, setCopied] = useState(false);
  const [hovered, setHovered] = useState(false);

  const handleClose = () => {
    void closePinWindow(pinId);
  };

  const handleCopy = async () => {
    try {
      await copyPinImage(pinId);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      // ignore
    }
  };

  // Esc to close, Cmd+C to copy
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        handleClose();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void handleCopy();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [pinId]);

  // Wheel to zoom the pinned window smoothly
  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.08 : 0.92;
    const nextScale = Math.max(0.25, Math.min(3.0, scale * factor));
    setScale(nextScale);
    const nextW = Math.max(80, Math.round(initialWidth * nextScale));
    const nextH = Math.max(50, Math.round(initialHeight * nextScale));
    void getCurrentWindow().setSize(new LogicalSize(nextW, nextH));
  };

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button === 0) {
      void getCurrentWindow().startDragging();
    }
  };

  return (
    <div
      className="pin-root"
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
      <img
        className="pin-image"
        src={`sketchshot://localhost/pin/${pinId}.png`}
        alt=""
        draggable={false}
      />

      {hovered && (
        <div
          className="pin-controls"
          onMouseDown={(e) => e.stopPropagation()}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          <span className="pin-scale">{Math.round(scale * 100)}%</span>
          <button
            type="button"
            className="pin-btn"
            title="复制图片 (⌘C)"
            onClick={() => void handleCopy()}
          >
            <Copy size={13} />
          </button>
          <button
            type="button"
            className="pin-btn pin-btn--close"
            title="关闭钉图 (双击 / Esc / 右键)"
            onClick={handleClose}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {copied && <div className="pin-toast">已复制</div>}
    </div>
  );
};
