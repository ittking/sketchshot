export type AppLanguage = "en" | "zh-CN";

export interface Messages {
  // Capture hint & toasts
  captureHint: string;
  laserHint: string;
  copiedHex: (hex: string) => string;
  magnifierCopyKey: string;
  translatingToast: string;
  noTextFoundToast: string;
  translatedToast: (count: number) => string;
  showingOriginalToast: string;
  showingTranslationToast: string;

  // Toolbar tools
  toolSelect: string;
  toolRect: string;
  toolEllipse: string;
  toolArrow: string;
  toolLine: string;
  toolPen: string;
  toolHighlighter: string;
  toolSticky: string;
  toolText: string;
  toolStep: string;
  toolMosaic: string;
  toolEraser: string;
  toolTranslate: string;
  toolToggleTranslation: string;
  toolUndo: string;
  toolRedo: string;
  toolPin: string;
  toolSave: string;
  toolCopy: string;
  toolCancel: string;
  toolDone: string;

  // Style popover
  widthThin: string;
  widthMedium: string;
  widthThick: string;
  mosaicFine: string;
  mosaicMedium: string;
  mosaicCoarse: string;
  mosaicPatternPixel: string;
  mosaicPatternZebra: string;
  mosaicPatternMushroom: string;
  mosaicPatternConfetti: string;
  mosaicPatternHatch: string;
  stickyTextColorLabel: string;
  stickyBgColorLabel: string;
  nextStepLabel: (n: number) => string;
  resetToOne: string;

  // Pin window
  pinDragTooltip: string;
  pinResetZoomTooltip: string;
  pinCopyTooltip: string;
  pinSaveTooltip: string;
  pinCloseTooltip: string;
  pinCopied: string;
  pinSaved: string;

  // Preferences window
  prefsTitle: string;
  prefsSubtitle: string;
  sectionGeneral: string;
  labelLanguage: string;
  languageDesc: string;
  sectionShortcuts: string;
  labelCaptureShortcut: string;
  labelLaserShortcut: string;
  shortcutDesc: string;
  shortcutRecording: string;
  shortcutClickToRecord: string;
  shortcutResetDefault: string;
  sectionTranslation: string;
  labelEnableTranslation: string;
  enableTranslationDesc: string;
  labelTargetLang: string;
  targetLangDesc: string;
  labelProvider: string;
  providerBuiltinTitle: string;
  providerBuiltinDesc: string;
  providerAiTitle: string;
  providerAiDesc: string;
  labelBaseUrl: string;
  labelApiKey: string;
  labelModel: string;
  btnSave: string;
  btnSaving: string;
  statusSaved: string;
  ocrPlatformNote: string;
  groupAppearance: string;
  groupAbout: string;
  labelOcrEngine: string;
  ocrEngineValue: string;
  labelVersion: string;
  groupGlobalShortcuts: string;
  groupInOverlayShortcuts: string;
  shortcutCopyColor: string;
  shortcutCopyImage: string;
  shortcutExitOrCancel: string;
  shortcutUndoRedo: string;
  groupOutput: string;
  groupEngine: string;
  groupAiConfig: string;
  groupStartupAndUpdates: string;
  labelLaunchAtLogin: string;
  launchAtLoginDesc: string;
  labelAutoCheckUpdates: string;
  autoCheckUpdatesDesc: string;
  btnCheckUpdates: string;
  btnCheckingUpdates: string;
  btnInstallUpdate: string;
  btnDownloadingUpdate: string;
  updateUpToDate: (version: string) => string;
  updateAvailableTitle: (version: string) => string;
  updateInstalling: string;
  updateCheckFailed: string;
}

const en: Messages = {
  captureHint: "Drag to select or click a window · Press C or Right-click to copy color · Move across displays · Esc to cancel",
  laserHint: "Laser Pointer · Hold & draw on screen · Esc or Right-click to exit",
  copiedHex: (hex) => `Copied ${hex}`,
  magnifierCopyKey: "C / Right-click",
  translatingToast: "Recognizing & translating text...",
  noTextFoundToast: "No text detected in selection",
  translatedToast: (n) => `Translated ${n} text block${n === 1 ? "" : "s"}`,
  showingOriginalToast: "Showing original image",
  showingTranslationToast: "Showing translated overlay",

  toolSelect: "Select / Move elements",
  toolRect: "Hand-drawn Rectangle",
  toolEllipse: "Hand-drawn Ellipse",
  toolArrow: "Hand-drawn Arrow (click to bend, double-click to finish)",
  toolLine: "Hand-drawn Line (click to bend, double-click to finish)",
  toolPen: "Freehand Pen",
  toolHighlighter: "Highlighter",
  toolSticky: "Sticky Note (drag or click, double-click to type)",
  toolText: "Hand-drawn Text",
  toolStep: "Auto Step Number (1, 2, 3)",
  toolMosaic: "Mosaic Blur (drag to pixelate)",
  toolEraser: "Eraser",
  toolTranslate: "Translate Text in Place",
  toolToggleTranslation: "Toggle Translation / Original",
  toolUndo: "Undo (⌘Z)",
  toolRedo: "Redo (⌘⇧Z)",
  toolPin: "Pin to Desktop",
  toolSave: "Save As...",
  toolCopy: "Copy to Clipboard (Enter)",
  toolCancel: "Cancel (Esc)",
  toolDone: "Done & Copy (Enter)",

  widthThin: "Thin",
  widthMedium: "Medium",
  widthThick: "Thick",
  mosaicFine: "Fine",
  mosaicMedium: "Medium",
  mosaicCoarse: "Coarse",
  mosaicPatternPixel: "Pixel Mosaic",
  mosaicPatternZebra: "Zebra Stripes",
  mosaicPatternMushroom: "Yellow Mushroom Dots",
  mosaicPatternConfetti: "Pastel Confetti",
  mosaicPatternHatch: "Sketch Hatch",
  stickyTextColorLabel: "Text",
  stickyBgColorLabel: "Card",
  nextStepLabel: (n) => `Next: ${n}`,
  resetToOne: "Reset to 1",

  pinDragTooltip: "Drag to move window",
  pinResetZoomTooltip: "Reset image to 100% (⌘0)",
  pinCopyTooltip: "Copy image (⌘C)",
  pinSaveTooltip: "Save As... (⌘S)",
  pinCloseTooltip: "Close pin (Double-click / Esc / Right-click)",
  pinCopied: "Copied",
  pinSaved: "Saved",

  prefsTitle: "Preferences",
  prefsSubtitle: "Configure language, capture shortcut, and in-place screenshot translation.",
  sectionGeneral: "General",
  labelLanguage: "Interface Language",
  languageDesc: "Applies to menu bar, toolbar tooltips, pin windows, and preferences.",
  sectionShortcuts: "Shortcuts",
  labelCaptureShortcut: "Capture Screenshot",
  labelLaserShortcut: "Laser Pointer (Fullscreen)",
  shortcutDesc: "Click the box and press your desired key combination.",
  shortcutRecording: "Press shortcut keys...",
  shortcutClickToRecord: "Click to record",
  shortcutResetDefault: "Reset Default",
  sectionTranslation: "Screenshot Translation",
  labelEnableTranslation: "Enable Screenshot Translation",
  enableTranslationDesc: "Show the in-place OCR translation button on the capture toolbar.",
  labelTargetLang: "Default Target Language",
  targetLangDesc: "Detected text in screenshots will be translated into this language.",
  labelProvider: "Translation Engine",
  providerBuiltinTitle: "Built-in Free",
  providerBuiltinDesc: "Works out of the box with zero configuration.",
  providerAiTitle: "Custom AI (OpenAI Compatible)",
  providerAiDesc: "Use OpenAI, DeepSeek, local Ollama, or any compatible endpoint.",
  labelBaseUrl: "API Base URL",
  labelApiKey: "API Key",
  labelModel: "Model Name",
  btnSave: "Save Settings",
  btnSaving: "Saving...",
  statusSaved: "Settings saved and applied",
  ocrPlatformNote: "OCR runs 100% locally via Apple Vision (macOS) / Windows.Media.Ocr (Windows).",
  groupAppearance: "APPEARANCE & LANGUAGE",
  groupAbout: "ABOUT",
  labelOcrEngine: "OCR Engine",
  ocrEngineValue: "Apple Vision (Local · Offline)",
  labelVersion: "Version",
  groupGlobalShortcuts: "GLOBAL SHORTCUTS",
  groupInOverlayShortcuts: "IN-OVERLAY SHORTCUTS",
  shortcutCopyColor: "Copy Color (Magnifier)",
  shortcutCopyImage: "Copy Screenshot",
  shortcutExitOrCancel: "Exit Tool / Cancel Capture",
  shortcutUndoRedo: "Undo / Redo",
  groupOutput: "OUTPUT",
  groupEngine: "ENGINE",
  groupAiConfig: "AI ENDPOINT",
  groupStartupAndUpdates: "STARTUP & UPDATES",
  labelLaunchAtLogin: "Launch at Login",
  launchAtLoginDesc: "Automatically start SketchShot in the background when you sign in.",
  labelAutoCheckUpdates: "Automatically Check for Updates",
  autoCheckUpdatesDesc: "Check GitHub Releases on startup and notify you when a new version is available.",
  btnCheckUpdates: "Check for Updates",
  btnCheckingUpdates: "Checking...",
  btnInstallUpdate: "Update & Restart",
  btnDownloadingUpdate: "Downloading...",
  updateUpToDate: (v) => `You're up to date (v${v})`,
  updateAvailableTitle: (v) => `New version available: v${v}`,
  updateInstalling: "Installing update & restarting...",
  updateCheckFailed: "Unable to check for updates right now.",
};

const zhCN: Messages = {
  captureHint: "拖拽框选区域或单击选中窗口 · 按 C 或右键复制取色 · 移动鼠标切换显示器 · Esc 取消",
  laserHint: "激光笔演示模式 · 按住鼠标直接划屏 · 按 Esc 或右键退出",
  copiedHex: (hex) => `已复制色值 ${hex}`,
  magnifierCopyKey: "按 C / 右键复制",
  translatingToast: "正在识别文字并翻译...",
  noTextFoundToast: "当前选区内未识别到文字",
  translatedToast: (n) => `已完成 ${n} 处文字原位翻译`,
  showingOriginalToast: "已切换为原文画面",
  showingTranslationToast: "已切换为译文覆盖",

  toolSelect: "选择/移动元素",
  toolRect: "手绘矩形",
  toolEllipse: "手绘椭圆",
  toolArrow: "手绘箭头（单击可拐弯，双击结束）",
  toolLine: "手绘连线/折线（单击可拐弯，双击结束）",
  toolPen: "自由画笔",
  toolHighlighter: "手绘荧光笔",
  toolSticky: "手绘便利贴（拖拽或单击，双击可写字）",
  toolText: "手绘文字",
  toolStep: "自增手绘序号 (①②③)",
  toolMosaic: "马赛克打码（拖拽框选）",
  toolEraser: "橡皮擦",
  toolTranslate: "原位识别并翻译文字",
  toolToggleTranslation: "切换显示译文 / 原文",
  toolUndo: "撤销 (⌘Z)",
  toolRedo: "重做 (⌘⇧Z)",
  toolPin: "置顶钉图到桌面",
  toolSave: "另存为...",
  toolCopy: "复制到剪贴板 (Enter)",
  toolCancel: "取消 (Esc)",
  toolDone: "完成并复制 (Enter)",

  widthThin: "细",
  widthMedium: "中",
  widthThick: "粗",
  mosaicFine: "细颗粒",
  mosaicMedium: "中颗粒",
  mosaicCoarse: "粗颗粒",
  mosaicPatternPixel: "经典像素",
  mosaicPatternZebra: "斑马纹",
  mosaicPatternMushroom: "黄色香菇点点",
  mosaicPatternConfetti: "彩虹糖豆",
  mosaicPatternHatch: "手绘斜线",
  stickyTextColorLabel: "文字",
  stickyBgColorLabel: "背景",
  nextStepLabel: (n) => `下一序号: ${n}`,
  resetToOne: "重置为 1",

  pinDragTooltip: "按住拖动窗口",
  pinResetZoomTooltip: "重置为 100% (⌘0)",
  pinCopyTooltip: "复制图片 (⌘C)",
  pinSaveTooltip: "另存为... (⌘S)",
  pinCloseTooltip: "关闭钉图 (双击 / Esc / 右键)",
  pinCopied: "已复制",
  pinSaved: "已保存",

  prefsTitle: "偏好设置",
  prefsSubtitle: "配置界面语言、全局截图快捷键与截图原位翻译引擎。",
  sectionGeneral: "通用",
  labelLanguage: "界面语言",
  languageDesc: "实时应用于菜单栏、工具栏提示、图钉窗口与偏好设置。",
  sectionShortcuts: "快捷键",
  labelCaptureShortcut: "开始截图快捷键",
  labelLaserShortcut: "激光笔演示快捷键",
  shortcutDesc: "点击录制框后直接按下新的组合键即可录入并生效。",
  shortcutRecording: "请按下新的快捷键组合...",
  shortcutClickToRecord: "点击录制",
  shortcutResetDefault: "恢复默认",
  sectionTranslation: "截图翻译",
  labelEnableTranslation: "启用截图翻译",
  enableTranslationDesc: "关闭后将隐藏截图工具栏中的翻译按钮。",
  labelTargetLang: "默认目标语言",
  targetLangDesc: "识别到截图中的文字后，将默认翻译为该目标语言并覆盖原位。",
  labelProvider: "翻译引擎",
  providerBuiltinTitle: "默认免配置翻译",
  providerBuiltinDesc: "开箱即用，无需填写 API Key。",
  providerAiTitle: "自定义 AI（OpenAI 兼容）",
  providerAiDesc: "支持 OpenAI、DeepSeek、本地 Ollama 等任意兼容接口。",
  labelBaseUrl: "API Base URL",
  labelApiKey: "API Key",
  labelModel: "模型名称",
  btnSave: "保存设置",
  btnSaving: "保存中...",
  statusSaved: "设置已保存并立即生效",
  ocrPlatformNote: "OCR 文字与坐标识别 100% 本地离线运行（macOS 原生 Vision / Windows 原生 WinRT OCR）。",
  groupAppearance: "外观与语言",
  groupAbout: "关于",
  labelOcrEngine: "OCR 引擎",
  ocrEngineValue: "Apple Vision（本地 · 离线）",
  labelVersion: "版本",
  groupGlobalShortcuts: "全局快捷键",
  groupInOverlayShortcuts: "截图内快捷键",
  shortcutCopyColor: "复制取色 (放大镜)",
  shortcutCopyImage: "复制截图",
  shortcutExitOrCancel: "退出工具 / 取消截图",
  shortcutUndoRedo: "撤销 / 重做",
  groupOutput: "输出",
  groupEngine: "翻译引擎",
  groupAiConfig: "AI 接口配置",
  groupStartupAndUpdates: "启动与更新",
  labelLaunchAtLogin: "开机自动启动",
  launchAtLoginDesc: "登录系统时自动在后台静默运行 SketchShot。",
  labelAutoCheckUpdates: "自动检查更新",
  autoCheckUpdatesDesc: "启动时自动检查 GitHub 新版本并提醒更新。",
  btnCheckUpdates: "检查更新",
  btnCheckingUpdates: "检查中...",
  btnInstallUpdate: "立即更新并重启",
  btnDownloadingUpdate: "正在下载...",
  updateUpToDate: (v) => `当前已是最新版本 (v${v})`,
  updateAvailableTitle: (v) => `发现新版本：v${v}`,
  updateInstalling: "正在安装更新并重启...",
  updateCheckFailed: "暂时无法连接到更新服务器。",
};

// Initial render while native preferences are loading.
export function getInitialLanguage(): AppLanguage {
  return /^zh(?:[-_]|$)/i.test(navigator.language) ? "zh-CN" : "en";
}

export function getMessages(lang: string): Messages {
  return lang === "zh-CN" ? zhCN : en;
}
