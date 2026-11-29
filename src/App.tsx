import { useCallback, useEffect, useMemo, useState } from "react";
import { PinWindow } from "./components/PinWindow";
import { SelectionOverlay } from "./components/SelectionOverlay";
import {
  cancelCapture,
  copyAnnotatedPng,
  copyRegion,
  getCaptureMeta,
  notifyOverlayReady,
  onActiveScreenChanged,
  onCaptureReady,
  pinAnnotatedPng,
  pinRegion,
  saveAnnotatedPng,
  saveRegion,
  setActiveScreen,
  setSelectionLocked,
} from "./lib/tauri-api";
import type { CaptureMeta, Rect } from "./types/capture";
import "./App.css";

function getWindowParams(): {
  pinId: number | null;
  pinW: number;
  pinH: number;
  screenIndex: number;
} {
  const params = new URLSearchParams(window.location.search);
  const rawPin = params.get("pin");
  const pinId = rawPin ? Number.parseInt(rawPin, 10) : null;
  const pinW = Number.parseInt(params.get("w") ?? "400", 10) || 400;
  const pinH = Number.parseInt(params.get("h") ?? "300", 10) || 300;
  const rawScreen = params.get("screen");
  const parsedScreen = rawScreen ? Number.parseInt(rawScreen, 10) : 0;
  return {
    pinId: pinId !== null && Number.isFinite(pinId) && pinId > 0 ? pinId : null,
    pinW,
    pinH,
    screenIndex: Number.isFinite(parsedScreen) && parsedScreen >= 0 ? parsedScreen : 0,
  };
}

function CaptureApp({ screenIndex }: { screenIndex: number }) {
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
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (active) {
              void notifyOverlayReady(nextMeta.screenIndex, nextMeta.seq);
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

  const handlePin = useCallback(
    async (rect: Rect, annotatedPng: Uint8Array | null) => {
      if (annotatedPng) {
        await pinAnnotatedPng(annotatedPng, rect.width, rect.height);
      } else {
        await pinRegion(screenIndex, rect);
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
      onPin={handlePin}
      onCancel={handleCancel}
    />
  );
}

function App() {
  const params = useMemo(() => getWindowParams(), []);

  if (params.pinId !== null) {
    return (
      <PinWindow
        pinId={params.pinId}
        initialWidth={params.pinW}
        initialHeight={params.pinH}
      />
    );
  }

  return <CaptureApp screenIndex={params.screenIndex} />;
}

export default App;
