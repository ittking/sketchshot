import { exportToCanvas, getCommonBounds } from "@excalidraw/excalidraw";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { CaptureMeta, Rect, TranslatedBlock } from "../types/capture";
import { renderTranslationOverlayCanvas } from "./translation-overlay";

/**
 * Composites the selected region of the captured screen image with:
 * 1. Optional in-place translated text overlay
 * 2. All visible Excalidraw hand-drawn annotations
 * at native Retina resolution.
 * Returns null if there are neither annotations nor active translations (caller can use fast native Rust crop).
 */
export async function composeAnnotatedPngBytes(
  bgImage: HTMLImageElement,
  meta: CaptureMeta,
  rect: Rect,
  api: ExcalidrawImperativeAPI | null,
  translatedBlocks: TranslatedBlock[] = [],
  beforeComposite?: () => Promise<void>
): Promise<Uint8Array | null> {
  const allElements = api ? api.getSceneElements() : [];
  const visibleElements = allElements.filter((el) => !el.isDeleted);
  const hasTranslation = translatedBlocks.length > 0;

  if (visibleElements.length === 0 && !hasTranslation) {
    return null;
  }

  if (beforeComposite) await beforeComposite();

  const scaleX = meta.width / Math.max(1, meta.logicalWidth);
  const scaleY = meta.height / Math.max(1, meta.logicalHeight);

  const srcX = Math.max(0, Math.round(rect.x * scaleX));
  const srcY = Math.max(0, Math.round(rect.y * scaleY));
  const outW = Math.max(1, Math.min(meta.width - srcX, Math.round(rect.width * scaleX)));
  const outH = Math.max(1, Math.min(meta.height - srcY, Math.round(rect.height * scaleY)));

  const composite = document.createElement("canvas");
  composite.width = outW;
  composite.height = outH;
  const ctx = composite.getContext("2d");
  if (!ctx) {
    throw new Error("Failed to acquire 2D canvas context for export");
  }

  // 1. Draw the exact cropped Retina background region
  ctx.drawImage(bgImage, srcX, srcY, outW, outH, 0, 0, outW, outH);

  // 2. Draw in-place translated text overlay if active
  if (hasTranslation) {
    const translationCanvas = renderTranslationOverlayCanvas(
      bgImage,
      meta,
      rect,
      translatedBlocks
    );
    ctx.drawImage(translationCanvas, 0, 0);
    translationCanvas.width = translationCanvas.height = 0;
  }

  // 3. Render Excalidraw annotations transparently at exact Retina scale
  if (api && visibleElements.length > 0) {
    const [minX, minY] = getCommonBounds(visibleElements);
    const appState = api.getAppState();
    const files = api.getFiles();
    // Generous padding so thick highlighter strokes (~33px diameter) are never clipped
    const exportPadding = 32;

    const annotationCanvas = await exportToCanvas({
      elements: visibleElements,
      appState: {
        ...appState,
        exportBackground: false,
        viewBackgroundColor: "transparent",
        exportScale: scaleX,
      },
      files,
      exportPadding,
      getDimensions: (width: number, height: number) => ({
        width: Math.ceil(width * scaleX),
        height: Math.ceil(height * scaleY),
        scale: scaleX,
      }),
    });

    const scrollX = appState.scrollX ?? 0;
    const scrollY = appState.scrollY ?? 0;
    const drawX = Math.round((minX + scrollX - exportPadding) * scaleX);
    const drawY = Math.round((minY + scrollY - exportPadding) * scaleY);

    ctx.drawImage(annotationCanvas, drawX, drawY);
    annotationCanvas.width = annotationCanvas.height = 0;
  }

  const blob = await new Promise<Blob | null>((resolve) =>
    composite.toBlob(resolve, "image/png")
  );
  composite.width = composite.height = 0;
  if (!blob) {
    throw new Error("Failed to encode annotated screenshot PNG");
  }

  const arrayBuffer = await blob.arrayBuffer();
  return new Uint8Array(arrayBuffer);
}
