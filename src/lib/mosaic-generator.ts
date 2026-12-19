import type { CaptureMeta, MosaicPattern, Rect } from "../types/capture";

export function generateMosaicDataUrl(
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
  const encode = () => {
    try {
      return outCanvas.toDataURL("image/png");
    } finally {
      outCanvas.width = outCanvas.height = 0;
    }
  };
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
    smallCanvas.width = smallCanvas.height = 0;
    return encode();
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
    return encode();
  }

  if (pattern === "mushroom") {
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
          const capR = cell * 0.26;
          oCtx.fillStyle = "#ffe8a3";
          oCtx.strokeStyle = "#d99126";
          oCtx.lineWidth = Math.max(1.2, cell * 0.045);
          oCtx.beginPath();
          oCtx.roundRect(cx - capR * 0.36, cy - capR * 0.05, capR * 0.72, capR * 0.85, capR * 0.22);
          oCtx.fill();
          oCtx.stroke();
          oCtx.fillStyle = "#f59f00";
          oCtx.beginPath();
          oCtx.arc(cx, cy, capR, Math.PI, 0, false);
          oCtx.quadraticCurveTo(cx + capR, cy + capR * 0.16, cx, cy + capR * 0.14);
          oCtx.quadraticCurveTo(cx - capR, cy + capR * 0.16, cx - capR, cy);
          oCtx.closePath();
          oCtx.fill();
          oCtx.stroke();
          oCtx.fillStyle = "#fff9db";
          oCtx.beginPath();
          oCtx.arc(cx - capR * 0.36, cy - capR * 0.34, capR * 0.16, 0, Math.PI * 2);
          oCtx.arc(cx + capR * 0.3, cy - capR * 0.44, capR * 0.13, 0, Math.PI * 2);
          oCtx.arc(cx + capR * 0.06, cy - capR * 0.18, capR * 0.1, 0, Math.PI * 2);
          oCtx.fill();
        } else {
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
    return encode();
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
          const rw = step * 0.46;
          const rh = step * 0.22;
          oCtx.beginPath();
          oCtx.roundRect(-rw / 2, -rh / 2, rw, rh, rh / 2);
          oCtx.fill();
        } else {
          oCtx.beginPath();
          oCtx.arc(0, 0, step * 0.18, 0, Math.PI * 2);
          oCtx.fill();
        }
        oCtx.restore();
      }
    }
    return encode();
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
  return encode();
}
