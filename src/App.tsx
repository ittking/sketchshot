import { useCallback, useEffect, useMemo, useState } from "react";
import { LaserOverlay } from "./components/LaserOverlay";
import { PinWindow } from "./components/PinWindow";
import { SelectionOverlay } from "./components/SelectionOverlay";
import { SettingsWindow } from "./components/SettingsWindow";
import {
  cancelCapture,
  copyAnnotatedPng,
  copyRegion,
  getCaptureMeta,
  getSettings,
  notifyOverlayReady,
  onActiveScreenChanged,
  onCaptureReady,
  onSettingsChanged,
  pinAnnotatedPng,
  pinRegion,
  saveAnnotatedPng,
  saveRegion,
  setActiveScreen,
  setSelectionLocked,
  sketchshotUrl,
} from "./lib/tauri-api";
import type { CaptureMeta, Rect } from "./types/capture";
import "./App.css";

function getWindowParams(): {
  isSettings: boolean;
  pinId: number | null;
  pinW: number;
  pinH: number;
  screenIndex: number;
} {
  const params = new URLSearchParams(window.location.search);
  const isSettings = params.get("settings") === "1";
  const rawPin = params.get("pin");
  const pinId = rawPin ? Number.parseInt(rawPin, 10) : null;
  const pinW = Number.parseInt(params.get("w") ?? "400", 10) || 400;
  const pinH = Number.parseInt(params.get("h") ?? "300", 10) || 300;
  const rawScreen = params.get("screen");
  const parsedScreen = rawScreen ? Number.parseInt(rawScreen, 10) : 0;
  return {
    isSettings,
    pinId: pinId !== null && Number.isFinite(pinId) && pinId > 0 ? pinId : null,
    pinW,
    pinH,
    screenIndex: Number.isFinite(parsedScreen) && parsedScreen >= 0 ? parsedScreen : 0,
  };
}

function useAppPrefs(): { language: string; translationEnabled: boolean } {
  const [language, setLanguage] = useState<string>("en");
  const [translationEnabled, setTranslationEnabled] = useState<boolean>(true);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | null = null;

    getSettings()
      .then((s) => {
        if (active && s) {
          if (s.language) setLanguage(s.language);
          if (typeof s.translationEnabled === "boolean") {
            setTranslationEnabled(s.translationEnabled);
          }
        }
      })
      .catch(() => {});

    onSettingsChanged((next) => {
      if (active && next) {
        if (next.language) setLanguage(next.language);
        if (typeof next.translationEnabled === "boolean") {
          setTranslationEnabled(next.translationEnabled);
        }
      }
    }).then((fn) => {
      if (active) {
        unlisten = fn;
      } else {
        fn();
      }
    });

    return () => {
      active = false;
      if (unlisten) unlisten();
    };
  }, []);

  return { language, translationEnabled };
}

function CaptureApp({
  screenIndex,
  language,
  translationEnabled,
}: {
  screenIndex: number;
  language: string;
  translationEnabled: boolean;
}) {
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
      const src = sketchshotUrl(`/screen/${nextMeta.screenIndex}.bmp?v=${nextMeta.seq}`);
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
        const isWindows = navigator.userAgent.includes("Windows");
        if (isWindows) {
          // Hidden WebView2 windows on Windows suspend requestAnimationFrame;
          // use setTimeout(0) so reveal is never stalled.
          window.setTimeout(() => {
            if (active) {
              void notifyOverlayReady(nextMeta.screenIndex, nextMeta.seq);
            }
          }, 0);
        } else {
          requestAnimationFrame(() => {
            requestAnimationFrame(() => {
              if (active) {
                void notifyOverlayReady(nextMeta.screenIndex, nextMeta.seq);
              }
            });
          });
        }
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

  if (meta.mode === "laser") {
    return (
      <LaserOverlay
        key={`laser-${screenIndex}-${meta.seq}`}
        imageSrc={readySrc}
        language={language}
        isActive={isActive}
        onRequestActivate={handleRequestActivate}
        onCancel={handleCancel}
      />
    );
  }

  return (
    <SelectionOverlay
      key={`${screenIndex}-${meta.seq}`}
      meta={meta}
      imageSrc={readySrc}
      language={language}
      translationEnabled={translationEnabled}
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
  const { language, translationEnabled } = useAppPrefs();

  if (params.isSettings) {
    return <SettingsWindow />;
  }

  if (params.pinId !== null) {
    return (
      <PinWindow
        pinId={params.pinId}
        initialWidth={params.pinW}
        initialHeight={params.pinH}
        language={language}
      />
    );
  }

  return (
    <CaptureApp
      screenIndex={params.screenIndex}
      language={language}
      translationEnabled={translationEnabled}
    />
  );
}

export default App;
