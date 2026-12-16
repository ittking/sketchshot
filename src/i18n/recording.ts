const en = {
  record: "Record region",
  stop: "Stop recording",
  cancel: "Discard",
  starting: "Starting…",
  finishing: "Generating MP4…",
  discarding: "Discarding…",
  blocked: "Stop recording to use screenshot or laser pointer.",
  preview: "Recording preview",
  noPlayback: "Preview is unavailable. You can still save the MP4.",
  duration: "Duration",
  dimensions: "Resolution",
  size: "File size",
  format: "Format",
  close: "Close",
  save: "Save to disk",
  saving: "Saving…",
  saved: "Recording saved.",
  errors: {
    recordingTooSmall: "Select at least 64 × 64 pixels to record.",
    recordingPermission: "Allow SketchShot in System Settings → Privacy & Security → Screen & System Audio Recording, then reopen SketchShot.",
    recordingUnsupported: "Recording requires macOS 12.3 or later.",
    recordingSelectionEnded: "This selection has ended. Select a region again.",
    recordingPreviewOpen: "Close the current recording preview before starting another recording.",
    recordingBusy: "A recording is already in progress.",
    recordingFailed: "Could not complete the recording. Check available disk space and try again.",
    recordingDisplayChanged: "The selected display is unavailable. Select a region again.",
    recordingSaveFailed: "Could not save the recording. Check the destination and try again.",
  },
};

const zh: typeof en = {
  record: "录屏",
  stop: "停止录屏",
  cancel: "放弃",
  starting: "正在开始…",
  finishing: "正在生成 MP4…",
  discarding: "正在放弃…",
  blocked: "请先停止录屏，再使用截图或激光笔。",
  preview: "录屏预览",
  noPlayback: "当前无法播放预览，仍可保存 MP4 文件。",
  duration: "时长",
  dimensions: "分辨率",
  size: "大小",
  format: "格式",
  close: "关闭",
  save: "保存到本地",
  saving: "正在保存…",
  saved: "录屏已保存。",
  errors: {
    recordingTooSmall: "录屏选区至少需要 64 × 64 像素。",
    recordingPermission: "请在「系统设置 → 隐私与安全性 → 屏幕与系统音频录制」中允许 SketchShot，然后重新打开 SketchShot。",
    recordingUnsupported: "录屏需要 macOS 12.3 或更新版本。",
    recordingSelectionEnded: "当前选区已结束，请重新框选。",
    recordingPreviewOpen: "请先关闭当前录屏预览，再开始下一次录屏。",
    recordingBusy: "正在录屏。",
    recordingFailed: "录屏未能完成。请检查磁盘可用空间后重试。",
    recordingDisplayChanged: "选区所在的显示器不可用，请重新框选。",
    recordingSaveFailed: "无法保存录屏。请检查目标位置后重试。",
  },
};

export function getRecordingMessages(language: string) {
  return language === "zh-CN" ? zh : en;
}

export function recordingError(messages: typeof en, error: unknown) {
  const code = String(error);
  return Object.prototype.hasOwnProperty.call(messages.errors, code)
    ? messages.errors[code as keyof typeof messages.errors]
    : messages.errors.recordingFailed;
}
