import { useEffect, useState } from "react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { Download, Square } from "lucide-react";
import { getRecordingMessages, recordingError } from "../i18n/recording";
import {
  closeRecordingPreview, endRecording, getRecordingStatus, getRecordingVideo, saveRecording,
  type RecordingStatus, type RecordingVideo,
} from "../lib/recording";
import "../styles/recording.css";

function timecode(seconds: number) {
  const whole = Math.floor(seconds);
  return [Math.floor(whole / 60), whole % 60].map((value) => String(value).padStart(2, "0")).join(":");
}

export function RecordingControl({ language }: { language: string }) {
  const t = getRecordingMessages(language);
  const [status, setStatus] = useState<RecordingStatus | null>(null);
  const [pending, setPending] = useState<"stop" | "cancel" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    async function refresh() {
      try {
        const next = await getRecordingStatus();
        if (active) setStatus(next);
      } catch (reason) {
        if (active) setError(recordingError(getRecordingMessages(language), reason));
      } finally {
        if (active) timer = window.setTimeout(refresh, 250);
      }
    }
    void refresh();
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [language]);

  const action = status?.action ?? pending;
  const elapsed = status?.elapsed ?? null;
  const finish = async (save: boolean) => {
    setError(null);
    setPending(save ? "stop" : "cancel");
    try {
      await endRecording(save);
    } catch (reason) {
      setPending(null);
      setError(recordingError(t, reason));
    }
  };

  return (
    <main className="recording-control" aria-label={t.record}>
      <div className="recording-readout">
        <span className="recording-dot" data-active={elapsed !== null && !action} aria-hidden="true" />
        {action || elapsed === null ? (
          <span role="status">{action === "stop" ? t.finishing : action === "cancel" ? t.discarding : t.starting}</span>
        ) : <span className="recording-time">{timecode(elapsed)}</span>}
      </div>
      <button type="button" className="recording-primary" onClick={() => void finish(true)}
        disabled={elapsed === null || !!action}>
        <Square size={12} aria-hidden="true" /> {t.stop}
      </button>
      <button type="button" onClick={() => void finish(false)} disabled={!!action}>{t.cancel}</button>
      {(error || status?.blocked) && (
        <div className="recording-notice" role="status">{error ?? t.blocked}</div>
      )}
    </main>
  );
}

export function RecordingPreview({ language }: { language: string }) {
  const t = getRecordingMessages(language);
  const [video, setVideo] = useState<RecordingVideo | null>(null);
  const [unplayable, setUnplayable] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getRecordingVideo().then((result) => {
      if (active) {
        setVideo(result);
        if (!result) setError("recordingFailed");
      }
    }).catch(() => {
      if (active) setError("recordingFailed");
    });
    return () => { active = false; };
  }, []);

  const save = async () => {
    setError(null);
    setSaving(true);
    try {
      if (await saveRecording()) setSaved(true);
    } catch {
      setError("recordingSaveFailed");
    } finally {
      setSaving(false);
    }
  };

  const close = () => {
    void closeRecordingPreview().catch(() => setError("recordingFailed"));
  };

  return (
    <main className="recording-preview">
      <div className="recording-player">
        {video && !unplayable && (
          <video controls playsInline preload="metadata" src={convertFileSrc(video.path)}
            aria-label={t.preview} onError={() => setUnplayable(true)} />
        )}
        {unplayable && <p>{t.noPlayback}</p>}
      </div>
      {video && (
        <dl className="recording-details">
          <div><dt>{t.duration}</dt><dd>{timecode(video.duration)}</dd></div>
          <div><dt>{t.dimensions}</dt><dd>{video.width} × {video.height}</dd></div>
          <div><dt>{t.format}</dt><dd>MP4</dd></div>
          <div><dt>{t.size}</dt><dd>{Intl.NumberFormat(language, {
            style: "unit",
            unit: video.bytes >= 1_000_000 ? "megabyte" : "kilobyte",
            maximumFractionDigits: 1,
          }).format(video.bytes >= 1_000_000 ? video.bytes / 1_000_000 : video.bytes / 1_000)}</dd></div>
        </dl>
      )}
      <footer className="recording-footer">
        <span role="status">{error ? recordingError(t, error) : saved ? t.saved : ""}</span>
        <button type="button" onClick={close} disabled={saving}>{t.close}</button>
        <button type="button" className="recording-primary" onClick={() => void save()}
          disabled={!video || saving}>
          <Download size={16} aria-hidden="true" /> {saving ? t.saving : t.save}
        </button>
      </footer>
    </main>
  );
}
