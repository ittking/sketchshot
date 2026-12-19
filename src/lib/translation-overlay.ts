import type { CaptureMeta, Rect, TranslatedBlock } from "../types/capture";

/**
 * Samples the average perimeter color around a text bounding box in the source image
 * so the in-place translation patch blends naturally into light, dark, or colored UIs.
 */
function samplePerimeterColor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  maxW: number,
  maxH: number
): { r: number; g: number; b: number } {
  const sx = Math.max(0, Math.floor(x) - 2);
  const sy = Math.max(0, Math.floor(y) - 2);
  const ex = Math.min(maxW - 1, Math.ceil(x + w) + 2);
  const ey = Math.min(maxH - 1, Math.ceil(y + h) + 2);
  const sw = Math.max(1, ex - sx);
  const sh = Math.max(1, ey - sy);

  const data = ctx.getImageData(sx, sy, sw, sh).data;
  let rSum = 0;
  let gSum = 0;
  let bSum = 0;
  let count = 0;

  const addPixel = (px: number, py: number) => {
    const idx = (py * sw + px) * 4;
    rSum += data[idx];
    gSum += data[idx + 1];
    bSum += data[idx + 2];
    count += 1;
  };

  for (let px = 0; px < sw; px += 2) {
    addPixel(px, 0);
    addPixel(px, sh - 1);
  }
  for (let py = 1; py < sh - 1; py += 2) {
    addPixel(0, py);
    addPixel(sw - 1, py);
  }

  if (count === 0) {
    return { r: 255, g: 255, b: 255 };
  }
  return {
    r: Math.round(rSum / count),
    g: Math.round(gSum / count),
    b: Math.round(bSum / count),
  };
}

/**
 * Renders in-place translated text patches onto a transparent Retina-resolution canvas
 * that aligns 1:1 with the selected screenshot region.
 */
export function renderTranslationOverlayCanvas(
  bgImage: HTMLImageElement,
  meta: CaptureMeta,
  rect: Rect,
  blocks: TranslatedBlock[]
): HTMLCanvasElement {
  const scaleX = meta.width / Math.max(1, meta.logicalWidth);
  const scaleY = meta.height / Math.max(1, meta.logicalHeight);

  const srcX = Math.max(0, Math.round(rect.x * scaleX));
  const srcY = Math.max(0, Math.round(rect.y * scaleY));
  const outW = Math.max(1, Math.min(meta.width - srcX, Math.round(rect.width * scaleX)));
  const outH = Math.max(1, Math.min(meta.height - srcY, Math.round(rect.height * scaleY)));

  // Offscreen copy of the cropped region purely for perimeter background color sampling
  const sampleCanvas = document.createElement("canvas");
  sampleCanvas.width = outW;
  sampleCanvas.height = outH;
  const sampleCtx = sampleCanvas.getContext("2d", { willReadFrequently: true });
  if (sampleCtx) {
    sampleCtx.drawImage(bgImage, srcX, srcY, outW, outH, 0, 0, outW, outH);
  }

  const outCanvas = document.createElement("canvas");
  outCanvas.width = outW;
  outCanvas.height = outH;
  const ctx = outCanvas.getContext("2d");
  if (!ctx) return outCanvas;

  for (const block of blocks) {
    const text = block.translatedText.trim();
    if (!text) continue;

    const bx = Math.max(0, Math.round(block.x * outW));
    const by = Math.max(0, Math.round(block.y * outH));
    const bw = Math.max(8, Math.round(block.width * outW));
    const bh = Math.max(8, Math.round(block.height * outH));

    const padX = Math.round(3 * scaleX);
    const padY = Math.round(2 * scaleY);
    const rx = Math.max(0, bx - padX);
    const ry = Math.max(0, by - padY);
    const rw = Math.min(outW - rx, bw + padX * 2);
    const rh = Math.min(outH - ry, bh + padY * 2);

    const bg = sampleCtx
      ? samplePerimeterColor(sampleCtx, bx, by, bw, bh, outW, outH)
      : { r: 255, g: 255, b: 255 };

    // 1. Cover original text with sampled background color
    ctx.fillStyle = `rgb(${bg.r}, ${bg.g}, ${bg.b})`;
    ctx.beginPath();
    ctx.roundRect(rx, ry, rw, rh, Math.round(3 * scaleX));
    ctx.fill();

    // 2. Pick high-contrast foreground text color based on background luminance
    const luminance = (0.299 * bg.r + 0.587 * bg.g + 0.114 * bg.b) / 255;
    ctx.fillStyle = luminance > 0.55 ? "#18181b" : "#f8fafc";

    // 3. Auto-fit clean system sans-serif font size to stay inside the original bounding box
    let fontSize = Math.max(Math.round(10 * scaleY), Math.round(bh * 0.78));
    const fontFamily =
      '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", "SF Pro Text", sans-serif';
    ctx.font = `500 ${fontSize}px ${fontFamily}`;

    const maxTextWidth = Math.max(12, rw - padX * 2);
    const measured = ctx.measureText(text).width;
    if (measured > maxTextWidth && measured > 0) {
      const ratio = maxTextWidth / measured;
      fontSize = Math.max(Math.round(9 * scaleY), Math.floor(fontSize * ratio));
      ctx.font = `500 ${fontSize}px ${fontFamily}`;
    }

    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(text, rx + padX, ry + rh / 2 + Math.round(0.5 * scaleY), maxTextWidth);
  }

  sampleCanvas.width = sampleCanvas.height = 0;
  return outCanvas;
}
