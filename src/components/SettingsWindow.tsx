import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowDownToLine,
  Check,
  Globe,
  Keyboard,
  Languages,
  RefreshCw,
  RotateCcw,
} from "lucide-react";
import { getMessages } from "../i18n";
import {
  checkForUpdate,
  getAppVersion,
  getPendingUpdate,
  getSettings,
  installUpdate,
  isUpdateDownloading,
  onTriggerUpdateCheck,
  onUpdateAvailable,
  onUpdateDownloadFinished,
  onUpdateDownloadProgress,
  testTranslation,
  updateSettings,
} from "../lib/tauri-api";
import type { AppSettings, UpdateInfo, UpdateProgress } from "../types/capture";

type PrefsTab = "general" | "shortcuts" | "translation";

const DEFAULT_SHORTCUT = "CommandOrControl+Shift+X";
const DEFAULT_LASER_SHORTCUT = "CommandOrControl+Shift+L";

const TARGET_LANGUAGES = [
  { code: "zh-CN", label: "简体中文 (Chinese Simplified)" },
  { code: "en", label: "English" },
  { code: "ja", label: "日本語 (Japanese)" },
  { code: "ko", label: "한국어 (Korean)" },
  { code: "fr", label: "Français (French)" },
  { code: "de", label: "Deutsch (German)" },
  { code: "es", label: "Español (Spanish)" },
];

function shortcutToKeycaps(shortcut: string): string[] {
  const isMac = navigator.platform.toUpperCase().includes("MAC");
  return shortcut
    .split("+")
    .filter(Boolean)
    .map((part) => {
      if (isMac) {
        if (part === "CommandOrControl" || part === "Super" || part === "Command") return "⌘";
        if (part === "Control") return "⌃";
        if (part === "Shift") return "⇧";
        if (part === "Alt") return "⌥";
      } else {
        if (part === "CommandOrControl") return "Ctrl";
        if (part === "Super") return "Win";
      }
      return part;
    });
}

function keyEventToTauriShortcut(e: KeyboardEvent): string | null {
  const key = e.key;
  if (["Shift", "Control", "Alt", "Meta", "CapsLock", "Tab"].includes(key)) {
    return null;
  }

  const mods: string[] = [];
  if (e.metaKey || e.ctrlKey) mods.push("CommandOrControl");
  if (e.altKey) mods.push("Alt");
  if (e.shiftKey) mods.push("Shift");

  if (mods.length === 0) return null;

  let mainKey = "";
  if (e.code.startsWith("Key") && e.code.length === 4) {
    mainKey = e.code.slice(3).toUpperCase();
  } else if (e.code.startsWith("Digit") && e.code.length === 6) {
    mainKey = e.code.slice(5);
  } else if (/^F([1-9]|1[0-2])$/.test(e.code)) {
    mainKey = e.code;
  } else if (e.code === "Space") {
    mainKey = "Space";
  } else {
    return null;
  }

  return [...mods, mainKey].join("+");
}

export const SettingsWindow: React.FC = () => {
  const [tab, setTab] = useState<PrefsTab>("general");
  const [appVersion, setAppVersion] = useState("0.1.0");
  const [settings, setSettings] = useState<AppSettings>({
    language: "en",
    captureShortcut: DEFAULT_SHORTCUT,
    laserShortcut: DEFAULT_LASER_SHORTCUT,
    translationEnabled: true,
    targetLanguage: "zh-CN",
    launchAtLogin: false,
    autoCheckUpdates: true,
  });
  const [recordingTarget, setRecordingTarget] = useState<"capture" | "laser" | null>(null);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [installingUpdate, setInstallingUpdate] = useState(false);
  const [downloadProgress, setDownloadProgress] = useState<UpdateProgress | null>(null);
  const [downloadFinished, setDownloadFinished] = useState(false);

  const t = getMessages(settings.language);
  const isMac = navigator.platform.toUpperCase().includes("MAC");

  const handleCheckUpdate = useCallback(async () => {
    setCheckingUpdate(true);
    setUpdateError(null);
    try {
      const info = await checkForUpdate();
      setUpdateInfo(info);
    } catch (err) {
      setUpdateError(String(err));
    } finally {
      setCheckingUpdate(false);
    }
  }, []);

  const handleInstallUpdate = useCallback(async () => {
    setInstallingUpdate(true);
    setUpdateError(null);
    setDownloadFinished(false);
    setDownloadProgress({ downloaded: 0, total: null });
    try {
      await installUpdate();
    } catch (err) {
      setUpdateError(String(err));
      setInstallingUpdate(false);
    }
  }, []);

  useEffect(() => {
    getSettings()
      .then((loaded) => setSettings(loaded))
      .catch((err) => setStatus({ kind: "err", text: String(err) }));
    getAppVersion()
      .then((ver) => setAppVersion(ver))
      .catch(() => {});
    getPendingUpdate()
      .then((pending) => {
        if (pending?.available) {
          setUpdateInfo(pending);
          setTab("general");
        }
      })
      .catch(() => {});
    isUpdateDownloading()
      .then((downloading) => {
        if (downloading) {
          setInstallingUpdate(true);
          setTab("general");
        }
      })
      .catch(() => {});

    const params = new URLSearchParams(window.location.search);
    if (params.get("checkUpdate") === "1") {
      setTab("general");
      void handleCheckUpdate();
    }

    const unlisteners: Array<() => void> = [];
    void onUpdateAvailable((info) => {
      setUpdateInfo(info);
      setTab("general");
    }).then((fn) => unlisteners.push(fn));

    void onTriggerUpdateCheck(() => {
      setTab("general");
      void handleCheckUpdate();
    }).then((fn) => unlisteners.push(fn));

    void onUpdateDownloadProgress((prog) => {
      setDownloadProgress(prog);
    }).then((fn) => unlisteners.push(fn));

    void onUpdateDownloadFinished(() => {
      setDownloadFinished(true);
    }).then((fn) => unlisteners.push(fn));

    return () => {
      for (const fn of unlisteners) fn();
    };
  }, [handleCheckUpdate]);

  const persistSettings = useCallback(
    async (next: AppSettings, showSavedBanner = false) => {
      setSettings(next);
      try {
        const saved = await updateSettings(next);
        setSettings(saved);
        if (showSavedBanner) {
          setStatus({ kind: "ok", text: getMessages(saved.language).statusSaved });
        } else {
          setStatus(null);
        }
      } catch (err) {
        setStatus({ kind: "err", text: String(err) });
      }
    },
    []
  );

  // Capture key combination while recording shortcut and auto-save immediately
  useEffect(() => {
    if (!recordingTarget) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === "Escape") {
        setRecordingTarget(null);
        return;
      }
      const combo = keyEventToTauriShortcut(e);
      if (combo) {
        const target = recordingTarget;
        setRecordingTarget(null);
        if (target === "laser") {
          void persistSettings({ ...settings, laserShortcut: combo }, true);
        } else {
          void persistSettings({ ...settings, captureShortcut: combo }, true);
        }
      }
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [recordingTarget, settings, persistSettings]);

  const handleTest = async () => {
    setTesting(true);
    setStatus(null);
    try {
      await persistSettings(settings, false);
      const sample = await testTranslation(settings);
      setStatus({ kind: "ok", text: t.statusTestOk(sample) });
    } catch (err) {
      setStatus({ kind: "err", text: String(err) });
    } finally {
      setTesting(false);
    }
  };

  const navItems: Array<{ id: PrefsTab; icon: React.FC<{ size?: number }>; label: string }> = [
    { id: "general", icon: Globe, label: t.sectionGeneral },
    { id: "shortcuts", icon: Keyboard, label: t.sectionShortcuts },
    { id: "translation", icon: Languages, label: t.sectionTranslation },
  ];

  const keycaps = shortcutToKeycaps(settings.captureShortcut);
  const laserKeycaps = shortcutToKeycaps(settings.laserShortcut || DEFAULT_LASER_SHORTCUT);

  return (
    <div className="mac-prefs">
      {/* Left macOS Sidebar */}
      <aside className="mac-sidebar">
        <div className="mac-brand">
          <img className="mac-brand-img" src="/app-icon.svg" alt="SketchShot" />
          <div className="mac-brand-meta">
            <div className="mac-brand-name">SketchShot</div>
            <div className="mac-brand-ver">v{appVersion}</div>
          </div>
        </div>

        <nav className="mac-nav">
          {navItems.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              className={`mac-nav-item ${tab === id ? "mac-nav-item--active" : ""}`}
              onClick={() => {
                setRecordingTarget(null);
                setStatus(null);
                setTab(id);
              }}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </aside>

      {/* Right macOS Inset Grouped Content */}
      <main className="mac-main">
        {tab === "general" && (
          <div className="mac-pane">
            <h1 className="mac-pane-title">{t.sectionGeneral}</h1>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupAppearance}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <span className="mac-row-label">{t.labelLanguage}</span>
                  <div className="mac-segmented">
                    <button
                      type="button"
                      className={`mac-seg-btn ${
                        settings.language === "en" ? "mac-seg-btn--active" : ""
                      }`}
                      onClick={() =>
                        void persistSettings({ ...settings, language: "en" }, false)
                      }
                    >
                      English
                    </button>
                    <button
                      type="button"
                      className={`mac-seg-btn ${
                        settings.language === "zh-CN" ? "mac-seg-btn--active" : ""
                      }`}
                      onClick={() =>
                        void persistSettings({ ...settings, language: "zh-CN" }, false)
                      }
                    >
                      简体中文
                    </button>
                  </div>
                </div>
              </div>
              <p className="mac-section-foot">{t.languageDesc}</p>
            </div>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupStartupAndUpdates}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <div>
                    <div className="mac-row-label">{t.labelLaunchAtLogin}</div>
                    <div className="mac-row-sub">{t.launchAtLoginDesc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.launchAtLogin}
                    className={`mac-switch ${settings.launchAtLogin ? "mac-switch--on" : ""}`}
                    onClick={() =>
                      void persistSettings(
                        { ...settings, launchAtLogin: !settings.launchAtLogin },
                        false
                      )
                    }
                  >
                    <span className="mac-switch-thumb" />
                  </button>
                </div>

                <div className="mac-row">
                  <div>
                    <div className="mac-row-label">{t.labelAutoCheckUpdates}</div>
                    <div className="mac-row-sub">{t.autoCheckUpdatesDesc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.autoCheckUpdates}
                    className={`mac-switch ${settings.autoCheckUpdates ? "mac-switch--on" : ""}`}
                    onClick={() =>
                      void persistSettings(
                        { ...settings, autoCheckUpdates: !settings.autoCheckUpdates },
                        false
                      )
                    }
                  >
                    <span className="mac-switch-thumb" />
                  </button>
                </div>
              </div>
            </div>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupAbout}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <span className="mac-row-label">{t.labelOcrEngine}</span>
                  <span className="mac-row-value">{t.ocrEngineValue}</span>
                </div>
                <div className="mac-row">
                  <span className="mac-row-label">{t.labelVersion}</span>
                  <div className="mac-update-row-right">
                    <span className="mac-row-value">v{appVersion}</span>
                    <button
                      type="button"
                      className="mac-update-check-btn"
                      disabled={checkingUpdate || installingUpdate}
                      onClick={() => void handleCheckUpdate()}
                    >
                      <RefreshCw
                        size={12}
                        className={checkingUpdate ? "mac-spin" : undefined}
                      />
                      <span>
                        {checkingUpdate ? t.btnCheckingUpdates : t.btnCheckUpdates}
                      </span>
                    </button>
                  </div>
                </div>

                {updateInfo?.available && updateInfo.version && (
                  <div className="mac-update-card">
                    <div className="mac-update-card-top">
                      <div>
                        <div className="mac-update-title">
                          {t.updateAvailableTitle(updateInfo.version)}
                        </div>
                        {updateInfo.notes && (
                          <div className="mac-update-notes">{updateInfo.notes}</div>
                        )}
                      </div>
                      <button
                        type="button"
                        className="mac-action-btn mac-update-install-btn"
                        disabled={installingUpdate}
                        onClick={() => void handleInstallUpdate()}
                      >
                        <ArrowDownToLine size={13} />
                        <span>
                          {installingUpdate
                            ? t.btnDownloadingUpdate
                            : t.btnInstallUpdate}
                        </span>
                      </button>
                    </div>

                    {installingUpdate && (
                      <div className="mac-update-progress-wrap">
                        <div className="mac-progress-track">
                          <div
                            className="mac-progress-bar"
                            style={{
                              width:
                                downloadFinished
                                  ? "100%"
                                  : downloadProgress?.total && downloadProgress.total > 0
                                    ? `${Math.min(
                                        100,
                                        Math.round(
                                          (downloadProgress.downloaded /
                                            downloadProgress.total) *
                                            100
                                        )
                                      )}%`
                                    : "35%",
                            }}
                          />
                        </div>
                        <div className="mac-update-progress-text">
                          {downloadFinished
                            ? t.updateInstalling
                            : downloadProgress?.total && downloadProgress.total > 0
                              ? `${Math.round(
                                  (downloadProgress.downloaded /
                                    downloadProgress.total) *
                                    100
                                )}% (${(downloadProgress.downloaded / 1048576).toFixed(1)} / ${(
                                  downloadProgress.total / 1048576
                                ).toFixed(1)} MB)`
                              : `${(
                                  (downloadProgress?.downloaded ?? 0) / 1048576
                                ).toFixed(1)} MB`}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {updateInfo && !updateInfo.available && !updateError && (
                  <div className="mac-update-status-row mac-update-status-row--ok">
                    <Check size={13} />
                    <span>{t.updateUpToDate(updateInfo.currentVersion)}</span>
                  </div>
                )}

                {updateError && (
                  <div className="mac-update-status-row mac-update-status-row--err">
                    <span>{t.updateCheckFailed}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {tab === "shortcuts" && (
          <div className="mac-pane">
            <h1 className="mac-pane-title">{t.sectionShortcuts}</h1>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupGlobalShortcuts}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <span className="mac-row-label">{t.labelCaptureShortcut}</span>
                  <div className="mac-shortcut-right">
                    <button
                      type="button"
                      className={`mac-recorder ${
                        recordingTarget === "capture" ? "mac-recorder--active" : ""
                      }`}
                      onClick={() =>
                        setRecordingTarget((r) => (r === "capture" ? null : "capture"))
                      }
                      title={t.shortcutClickToRecord}
                    >
                      {recordingTarget === "capture" ? (
                        <span className="mac-recorder-prompt">{t.shortcutRecording}</span>
                      ) : (
                        <span className="mac-keycaps">
                          {keycaps.map((k, i) => (
                            <kbd key={`${k}-${i}`} className="mac-kbd">
                              {k}
                            </kbd>
                          ))}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="mac-mini-btn"
                      title={t.shortcutResetDefault}
                      onClick={() => {
                        setRecordingTarget(null);
                        void persistSettings(
                          { ...settings, captureShortcut: DEFAULT_SHORTCUT },
                          true
                        );
                      }}
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>

                <div className="mac-row">
                  <span className="mac-row-label">{t.labelLaserShortcut}</span>
                  <div className="mac-shortcut-right">
                    <button
                      type="button"
                      className={`mac-recorder ${
                        recordingTarget === "laser" ? "mac-recorder--active" : ""
                      }`}
                      onClick={() =>
                        setRecordingTarget((r) => (r === "laser" ? null : "laser"))
                      }
                      title={t.shortcutClickToRecord}
                    >
                      {recordingTarget === "laser" ? (
                        <span className="mac-recorder-prompt">{t.shortcutRecording}</span>
                      ) : (
                        <span className="mac-keycaps">
                          {laserKeycaps.map((k, i) => (
                            <kbd key={`${k}-${i}`} className="mac-kbd">
                              {k}
                            </kbd>
                          ))}
                        </span>
                      )}
                    </button>
                    <button
                      type="button"
                      className="mac-mini-btn"
                      title={t.shortcutResetDefault}
                      onClick={() => {
                        setRecordingTarget(null);
                        void persistSettings(
                          { ...settings, laserShortcut: DEFAULT_LASER_SHORTCUT },
                          true
                        );
                      }}
                    >
                      <RotateCcw size={13} />
                    </button>
                  </div>
                </div>
              </div>
              <p className="mac-section-foot">{t.shortcutDesc}</p>
            </div>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupInOverlayShortcuts}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <span className="mac-row-label">{t.shortcutCopyColor}</span>
                  <span className="mac-keycaps">
                    <kbd className="mac-kbd">C</kbd>
                    <kbd className="mac-kbd">
                      {settings.language === "zh-CN" ? "右键" : "Right-click"}
                    </kbd>
                  </span>
                </div>
                <div className="mac-row">
                  <span className="mac-row-label">{t.shortcutCopyImage}</span>
                  <span className="mac-keycaps">
                    <kbd className="mac-kbd">Enter</kbd>
                  </span>
                </div>
                <div className="mac-row">
                  <span className="mac-row-label">{t.shortcutExitOrCancel}</span>
                  <span className="mac-keycaps">
                    <kbd className="mac-kbd">Esc</kbd>
                  </span>
                </div>
                <div className="mac-row">
                  <span className="mac-row-label">{t.shortcutUndoRedo}</span>
                  <span className="mac-keycaps">
                    <kbd className="mac-kbd">{isMac ? "⌘" : "Ctrl"}</kbd>
                    <kbd className="mac-kbd">Z</kbd>
                    <span className="mac-keycaps-sep">/</span>
                    <kbd className="mac-kbd">{isMac ? "⌘" : "Ctrl"}</kbd>
                    <kbd className="mac-kbd">{isMac ? "⇧" : "Shift"}</kbd>
                    <kbd className="mac-kbd">Z</kbd>
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {tab === "translation" && (
          <div className="mac-pane">
            <h1 className="mac-pane-title">{t.sectionTranslation}</h1>

            <div className="mac-section">
              <div className="mac-section-header">{t.groupOutput}</div>
              <div className="mac-group">
                <div className="mac-row">
                  <div>
                    <div className="mac-row-label">{t.labelEnableTranslation}</div>
                    <div className="mac-row-sub">{t.enableTranslationDesc}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={settings.translationEnabled}
                    className={`mac-switch ${
                      settings.translationEnabled ? "mac-switch--on" : ""
                    }`}
                    onClick={() =>
                      void persistSettings(
                        { ...settings, translationEnabled: !settings.translationEnabled },
                        false
                      )
                    }
                  >
                    <span className="mac-switch-thumb" />
                  </button>
                </div>

                {settings.translationEnabled && (
                  <div className="mac-row">
                    <span className="mac-row-label">{t.labelTargetLang}</span>
                    <select
                      className="mac-select"
                      value={settings.targetLanguage}
                      onChange={(e) =>
                        void persistSettings(
                          { ...settings, targetLanguage: e.target.value },
                          false
                        )
                      }
                    >
                      {TARGET_LANGUAGES.map((lang) => (
                        <option key={lang.code} value={lang.code}>
                          {lang.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <p className="mac-section-foot">{t.ocrPlatformNote}</p>
            </div>

            {settings.translationEnabled && (
              <div className="mac-test-bar">
                <div className="mac-status-slot">
                  {status && (
                    <span
                      className={`mac-status ${
                        status.kind === "ok" ? "mac-status--ok" : "mac-status--err"
                      }`}
                    >
                      {status.kind === "ok" && <Check size={13} />}
                      <span>{status.text}</span>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="mac-action-btn"
                  disabled={testing}
                  onClick={() => void handleTest()}
                >
                  {testing ? t.btnTesting : t.btnTestConnection}
                </button>
              </div>
            )}
          </div>
        )}

        {tab !== "translation" && status && (
          <div className="mac-floating-status">
            <span
              className={`mac-status ${
                status.kind === "ok" ? "mac-status--ok" : "mac-status--err"
              }`}
            >
              {status.kind === "ok" && <Check size={13} />}
              <span>{status.text}</span>
            </span>
          </div>
        )}
      </main>
    </div>
  );
};
