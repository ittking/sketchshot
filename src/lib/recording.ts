import { invoke } from "@tauri-apps/api/core";
import type { Rect } from "../types/capture";

export interface RecordingStatus {
  elapsed: number | null;
  action: "stop" | "cancel" | null;
  blocked: boolean;
}

export interface RecordingVideo {
  duration: number;
  width: number;
  height: number;
  bytes: number;
  path: string;
}

export const startRecording = (screenIndex: number, seq: number, rect: Rect) =>
  invoke<void>("start_recording", { screenIndex, seq, rect });

export const getRecordingStatus = () => invoke<RecordingStatus | null>("recording_status");
export const endRecording = (save: boolean) => invoke<void>("end_recording", { save });
export const getRecordingVideo = () => invoke<RecordingVideo | null>("recording_video");
export const saveRecording = () => invoke<boolean>("save_recording");
export const closeRecordingPreview = () => invoke<void>("close_recording_preview");
