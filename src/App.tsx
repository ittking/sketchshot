import { useCallback, useEffect, useMemo, useState } from "react";
import { LaserOverlay } from "./components/LaserOverlay";
import { RecordingControl, RecordingPreview } from "./components/RecordingWindow";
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
  onCaptureEnded,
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
import { getInitialLanguage } from "./i18n";

function getWindowParams(): {
  isSettings: boolean;
  recording: string | null;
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
    recording: params.get("recording"),
    pinId: pinId !== null && Number.isFinite(pinId) && pinId > 0 ? pinId : null,
    pinW,
    pinH,
    screenIndex: Number.isFinite(parsedScreen) && parsedScreen >= 0 ? parsedScreen : 0,
  };
}

function useAppPrefs(): { language: string; translationEnabled: boolean } {
  const [language, setLanguage] = useState<string>(getInitialLanguage);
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
  const [isActive, setIsActive] = useState(false);

  useEffect(() => {
    let active = true;
    let unlistenEnded: (() => void) | null = null;
    let unlistenCapture: (() => void) | null = null;
    let unlistenActive: (() => void) | null = null;

    let latestSeq = -1;
    const acceptCapture = (next: CaptureMeta) => {
      if (!active || next.screenIndex !== screenIndex || next.seq <= latestSeq) return;
      latestSeq = next.seq;
      setMeta(next);
      setIsActive(next.isActive);
    };

    // Subscribe before fetching metadata so a late response cannot reopen a closed scene.
    onCaptureEnded((seq) => {
      if (!active || seq < latestSeq) return;
      latestSeq = seq;
      // Release WebKit backing stores before React detaches the hidden scene.
      document.querySelectorAll("#root img").forEach((image) => image.removeAttribute("src"));
      document.querySelectorAll<HTMLCanvasElement>("#root canvas").forEach((canvas) => {
        canvas.width = canvas.height = 0;
      });
      setMeta(null);
      setIsActive(false);
    }).then(async (stop) => {
      if (!active) {
        stop();
        return;
      }
      unlistenEnded = stop;
      const fn = await onCaptureReady(acceptCapture);
      if (!active) {
        fn();
        return;
      }
      unlistenCapture = fn;
      const initial = await getCaptureMeta(screenIndex);
      if (initial) acceptCapture(initial);
    }).catch(console.error);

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
      unlistenEnded?.();
      if (unlistenCapture) unlistenCapture();
      if (unlistenActive) unlistenActive();
    };
  }, [screenIndex]);

  const handleCopy = useCallback(
    async (rect: Rect, annotatedPng: Uint8Array | null) => {
      if (annotatedPng) {
        await copyAnnotatedPng(annotatedPng, meta?.seq);
      } else {
        if (!meta) throw new Error("Capture has ended");
        await copyRegion(screenIndex, meta.seq, rect);
      }
    },
    [screenIndex, meta]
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

  const handleBackgroundLoad = (image: HTMLImageElement) => {
    if (!meta) return;
    void image.decode().then(() => {
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (image.isConnected) void notifyOverlayReady(screenIndex, meta.seq);
      }));
    }).catch(console.error);
  };

  if (!meta) {
    return <div className="capture-standby" />;
  }

  const imageSrc = sketchshotUrl(`/screen/${screenIndex}.bmp?v=${meta.seq}`);
  if (meta.mode === "laser") {
    return (
      <LaserOverlay
        key={`laser-${screenIndex}-${meta.seq}`}
        imageSrc={imageSrc}
        onBackgroundLoad={handleBackgroundLoad}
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
      imageSrc={imageSrc}
      onBackgroundLoad={handleBackgroundLoad}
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

  if (params.recording === "control") return <RecordingControl language={language} />;
  if (params.recording === "preview") return <RecordingPreview language={language} />;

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
