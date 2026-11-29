import { useCallback, useEffect, useMemo, useState } from "react";
import { SelectionOverlay } from "./components/SelectionOverlay";
import {
  cancelCapture,
  copyAnnotatedPng,
  copyRegion,
  getCaptureMeta,
  notifyOverlayReady,
  onActiveScreenChanged,
  onCaptureReady,
  saveAnnotatedPng,
  saveRegion,
  setActiveScreen,
  setSelectionLocked,
} from "./lib/tauri-api";
import type { CaptureMeta, Rect } from "./types/capture";
import "./App.css";

function getMyScreenIndex(): number {
  const params = new URLSearchParams(window.location.search);
  const raw = params.get("screen");
  const parsed = raw ? Number.parseInt(raw, 10) : 0;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function App() {
  const screenIndex = useMemo(() => getMyScreenIndex(), []);
  const [meta, setMeta] = useState<CaptureMeta | null>(null);
  const [readySrc, setReadySrc] = useState<string | null>(null);
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    let active = true;
    let unlistenCapture: (() => void) | null = null;
    let unlistenActive: (() => void) | null = null;

    const preloadAndReveal = async (
      nextMeta: CaptureMeta,
      shouldReveal: boolean
    ) => {
      if (nextMeta.screenIndex !== screenIndex) return;
      const src = `sketchshot://localhost/screen/${nextMeta.screenIndex}.bmp?v=${nextMeta.seq}`;
      try {
        const img = new Image();
        img.src = src;
        await img.decode();
      } catch {
        // Fallback: still proceed to render even if decode rejects
      }
      if (!active) return;
      setReadySrc(src);
      setMeta(nextMeta);
      setIsActive(nextMeta.isActive);
      if (shouldReveal) {
        // Window is already ordered front at alpha=0 so rAF runs at full 60Hz;
        // wait two animation frames so WKWebView GPU layer has painted the new frame.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (active) {
              void notifyOverlayReady(nextMeta.screenIndex);
            }
          });
        });
      }
    };

    getCaptureMeta(screenIndex)
      .then((initial) => {
        if (active && initial) {
          void preloadAndReveal(initial, false);
        }
      })
      .catch(() => {});

    onCaptureReady((nextMeta) => {
      if (active) {
        void preloadAndReveal(nextMeta, true);
      }
    }).then((fn) => {
      if (active) {
        unlistenCapture = fn;
      } else {
        fn();
      }
    });

    onActiveScreenChanged((activeIndex) => {
      if (active) {
        setIsActive(activeIndex === screenIndex);
      }
    }).then((fn) => {
      if (active) {
        unlistenActive = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      if (unlistenCapture) unlistenCapture();
      if (unlistenActive) unlistenActive();
    };
  }, [screenIndex]);

  const handleCopy = useCallback(
    async (rect: Rect, annotatedPng: Uint8Array | null) => {
      if (annotatedPng) {
        await copyAnnotatedPng(annotatedPng);
      } else {
        await copyRegion(screenIndex, rect);
      }
    },
    [screenIndex]
  );

  const handleSave = useCallback(
    async (rect: Rect, annotatedPng: Uint8Array | null) => {
      if (annotatedPng) {
        await saveAnnotatedPng(annotatedPng);
      } else {
        await saveRegion(screenIndex, rect);
      }
    },
    [screenIndex]
  );

  const handleCancel = useCallback(async () => {
    await cancelCapture();
  }, []);

  const handleRequestActivate = useCallback(() => {
    void setActiveScreen(screenIndex);
  }, [screenIndex]);

  const handleSelectionLockChange = useCallback((locked: boolean) => {
    void setSelectionLocked(locked);
  }, []);

  if (!meta || !readySrc) {
    return <div className="capture-standby" />;
  }

  return (
    <SelectionOverlay
      key={`${screenIndex}-${meta.seq}`}
      meta={meta}
      imageSrc={readySrc}
      isActive={isActive}
      onRequestActivate={handleRequestActivate}
      onSelectionLockChange={handleSelectionLockChange}
      onCopy={handleCopy}
      onSave={handleSave}
      onCancel={handleCancel}
    />
  );
}

export default App;
