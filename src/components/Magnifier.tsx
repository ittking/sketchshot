import React, { useEffect, useRef } from "react";
import { getMessages } from "../i18n";
import type { CaptureMeta } from "../types/capture";

interface MagnifierProps {
  bgImage: HTMLImageElement | null;
  meta: CaptureMeta;
  language: string;
  cursorX: number;
  cursorY: number;
  viewportWidth: number;
  viewportHeight: number;
  onHexChange: (hex: string) => void;
}

const GRID_CELLS = 11; // 11x11 sampled pixels
const CELL_PX = 12; // 132x132 canvas
const CANVAS_SIZE = GRID_CELLS * CELL_PX;
const BOX_WIDTH = 144;
const BOX_HEIGHT = 188;

function toHex(r: number, g: number, b: number): string {
  return (
    "#" +
    [r, g, b]
      .map((v) => v.toString(16).padStart(2, "0"))
      .join("")
      .toUpperCase()
  );
}

export const Magnifier: React.FC<MagnifierProps> = ({
  bgImage,
  meta,
  language,
  cursorX,
  cursorY,
  viewportWidth,
  viewportHeight,
  onHexChange,
}) => {
  const t = getMessages(language);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sampleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hexRef = useRef<string>("#000000");
  const swatchRef = useRef<HTMLSpanElement>(null);
  const hexTextRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !bgImage || !bgImage.complete || bgImage.naturalWidth === 0) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (!sampleCanvasRef.current) {
      const sc = document.createElement("canvas");
      sc.width = GRID_CELLS;
      sc.height = GRID_CELLS;
      sampleCanvasRef.current = sc;
    }

    const scaleX = meta.width / Math.max(1, meta.logicalWidth);
    const scaleY = meta.height / Math.max(1, meta.logicalHeight);
    const half = Math.floor(GRID_CELLS / 2);

    const centerPxX = Math.round(cursorX * scaleX);
    const centerPxY = Math.round(cursorY * scaleY);
    const srcX = centerPxX - half;
    const srcY = centerPxY - half;

    // Sample 11x11 raw pixels around cursor
    const sCtx = sampleCanvasRef.current.getContext("2d", {
      willReadFrequently: true,
    });
    if (sCtx) {
      sCtx.clearRect(0, 0, GRID_CELLS, GRID_CELLS);
      sCtx.imageSmoothingEnabled = false;
      sCtx.drawImage(
        bgImage,
        srcX,
        srcY,
        GRID_CELLS,
        GRID_CELLS,
        0,
        0,
        GRID_CELLS,
        GRID_CELLS
      );
      try {
        const pixel = sCtx.getImageData(half, half, 1, 1).data;
        const hex = toHex(pixel[0], pixel[1], pixel[2]);
        if (hex !== hexRef.current) {
          hexRef.current = hex;
          onHexChange(hex);
        }
        if (swatchRef.current) {
          swatchRef.current.style.backgroundColor = hex;
        }
        if (hexTextRef.current) {
          hexTextRef.current.textContent = hex;
        }
      } catch {
        // Ignore if image not ready
      }
    }

    // Draw zoomed pixel grid
    ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(
      sampleCanvasRef.current,
      0,
      0,
      GRID_CELLS,
      GRID_CELLS,
      0,
      0,
      CANVAS_SIZE,
      CANVAS_SIZE
    );

    // Subtle pixel grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID_CELLS; i++) {
      const p = i * CELL_PX + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, CANVAS_SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(CANVAS_SIZE, p);
      ctx.stroke();
    }

    // Highlight exact center pixel crosshair with soft light lavender
    const cStart = half * CELL_PX;
    ctx.strokeStyle = "#b4a7ff";
    ctx.lineWidth = 2;
    ctx.strokeRect(cStart + 1, cStart + 1, CELL_PX - 2, CELL_PX - 2);
  }, [bgImage, meta, cursorX, cursorY, onHexChange]);

  const offset = 20;
  let left = cursorX + offset;
  let top = cursorY + offset;

  if (left + BOX_WIDTH > viewportWidth - 10) {
    left = cursorX - BOX_WIDTH - offset;
  }
  if (top + BOX_HEIGHT > viewportHeight - 10) {
    top = cursorY - BOX_HEIGHT - offset;
  }

  const physX = Math.round(cursorX * (meta.width / Math.max(1, meta.logicalWidth)));
  const physY = Math.round(cursorY * (meta.height / Math.max(1, meta.logicalHeight)));

  return (
    <div className="magnifier" style={{ left, top }}>
      <canvas
        ref={canvasRef}
        className="magnifier-canvas"
        width={CANVAS_SIZE}
        height={CANVAS_SIZE}
      />
      <div className="magnifier-info">
        <div className="magnifier-color-row">
          <span ref={swatchRef} className="magnifier-swatch" />
          <span ref={hexTextRef} className="magnifier-hex">
            #000000
          </span>
        </div>
        <div className="magnifier-meta">
          <span>
            {physX}, {physY}
          </span>
          <span className="magnifier-key">{t.magnifierCopyKey}</span>
        </div>
      </div>
    </div>
  );
};
