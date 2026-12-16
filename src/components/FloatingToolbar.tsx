import React, { useLayoutEffect, useRef, useState } from "react";
import { getRecordingMessages } from "../i18n/recording";
import { getMessages } from "../i18n";
import type {
  AnnotationStyle,
  AnnotationTool,
  MosaicPattern,
  Rect,
} from "../types/capture";

interface FloatingToolbarProps {
  rect: Rect;
  viewportWidth: number;
  viewportHeight: number;
  language: string;
  translationEnabled: boolean;
  busy: boolean;
  translating: boolean;
  translationActive: boolean;
  hasTranslation: boolean;
  activeTool: AnnotationTool | null;
  selectedElementKind: AnnotationTool | null;
  style: AnnotationStyle;
  nextStepNumber: number;
  onSelectTool: (tool: AnnotationTool) => void;
  onChangeStyle: (next: Partial<AnnotationStyle>) => void;
  onResetStepNumber: () => void;
  onTranslate: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onPin: () => void;
  onCopy: () => void;
  onSave: () => void;
  onRecord?: () => void;
  recordingTooSmall: boolean;
  onCancel: () => void;
}

const TOOLBAR_HEIGHT = 44;
const POPOVER_HEIGHT = 38;
const TOOLBAR_GAP = 10;

const STANDARD_COLORS = [
  { value: "#d0bfff", label: "淡紫色" },
  { value: "#e03131", label: "手绘红" },
  { value: "#ff8787", label: "浅珊瑚粉" },
  { value: "#f08c00", label: "手绘橙" },
  { value: "#ffd43b", label: "奶油黄" },
  { value: "#2f9e44", label: "手绘绿" },
  { value: "#69db7c", label: "嫩草绿" },
  { value: "#1971c2", label: "手绘蓝" },
  { value: "#74c0fc", label: "晴空蓝" },
  { value: "#1e1e1e", label: "炭黑" },
  { value: "#ffffff", label: "纯白" },
];

const HIGHLIGHTER_COLORS = [
  { value: "#d0bfff", label: "淡薰衣草" },
  { value: "#ffe066", label: "柠檬黄" },
  { value: "#ffd8a8", label: "蜜桃橘" },
  { value: "#faa2c1", label: "樱花粉" },
  { value: "#99e9f2", label: "冰川青" },
  { value: "#a5d8ff", label: "晴空浅蓝" },
  { value: "#8ce99a", label: "薄荷绿" },
  { value: "#e9ecef", label: "浅雾灰" },
];

const STICKY_TEXT_COLORS = [
  { value: "#1e1e1e", label: "炭黑文字" },
  { value: "#495057", label: "柔灰文字" },
  { value: "#e03131", label: "手绘红文字" },
  { value: "#d9480f", label: "暖橘文字" },
  { value: "#2f9e44", label: "森林绿文字" },
  { value: "#6c5ce7", label: "浅紫文字" },
  { value: "#ffffff", label: "纯白文字" },
];

const STICKY_BG_COLORS = [
  { value: "#e5dbff", border: "#9b8afb", label: "淡紫便签" },
  { value: "#fff3bf", border: "#f59f00", label: "奶油黄便签" },
  { value: "#ffdeeb", border: "#f06595", label: "樱粉便签" },
  { value: "#d3f9d8", border: "#40c057", label: "薄荷便签" },
  { value: "#d0ebff", border: "#4dabf7", label: "晴空蓝便签" },
  { value: "#ffe8cc", border: "#ff922b", label: "蜜桃杏便签" },
  { value: "#ffffff", border: "#ced4da", label: "纯白便签" },
];

const MOSAIC_PATTERNS: Array<{ id: MosaicPattern; swatchClass: string }> = [
  { id: "pixel", swatchClass: "mosaic-swatch--pixel" },
  { id: "zebra", swatchClass: "mosaic-swatch--zebra" },
  { id: "mushroom", swatchClass: "mosaic-swatch--mushroom" },
  { id: "confetti", swatchClass: "mosaic-swatch--confetti" },
  { id: "hatch", swatchClass: "mosaic-swatch--hatch" },
];

const STROKE_WIDTHS: Array<{ value: 1 | 2 | 4; dotSize: number; label: string }> = [
  { value: 1, dotSize: 5, label: "细" },
  { value: 2, dotSize: 8, label: "中" },
  { value: 4, dotSize: 12, label: "粗" },
];

const MOSAIC_SIZES: Array<{ value: 8 | 14 | 22; label: string }> = [
  { value: 8, label: "细颗粒" },
  { value: 14, label: "中颗粒" },
  { value: 22, label: "粗颗粒" },
];

type SketchIconProps = { size?: number; strokeWidth?: number };

const SvgWrap: React.FC<SketchIconProps & { children: React.ReactNode }> = ({
  size = 18,
  strokeWidth = 1.85,
  children,
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={strokeWidth}
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    {children}
  </svg>
);

// Hand-drawn sketchy icon set
const SketchSelectIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M5.5 4.2c.2 4.8.6 9.8 1.2 14.2.3-.3 2.5-2.7 3.8-4.1 1.9 1.7 3.7 3.6 5.4 5.2l1.8-1.9c-1.7-1.6-3.4-3.3-5.2-5 1.9-.6 4.4-1.2 6.3-1.5-4.3-2.5-8.9-4.9-13.3-6.9z" />
  </SvgWrap>
);

const SketchRectIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M4.3 5.2c5.1-.4 10.6-.3 15.3.1.4 4.5.3 9.4-.1 13.7-5.2.4-10.3.3-15.1-.2-.4-4.4-.5-9.2-.1-13.6z" />
  </SvgWrap>
);

const SketchEllipseIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M12.4 4.1c4.9-.2 8.4 3.4 8.2 8.1-.2 4.6-3.9 8.1-8.7 8-4.7-.1-8.5-3.6-8.4-8.3.1-4.5 3.8-7.6 8.9-7.8z" />
  </SvgWrap>
);

const SketchArrowIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M5.2 18.6c3.8-3.6 8.2-7.8 13.2-12.7" />
    <path d="M11.6 5.6c2.5-.1 4.9-.1 7.1.1-.2 2.3-.3 4.8-.2 7.2" />
  </SvgWrap>
);

const SketchLineIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M4.2 17.5c2.4-2.8 4.4-5.4 6.2-7.8 1.5 1.8 2.9 3.6 4.4 5.2 1.8-2.6 3.5-5.3 5.1-8.2" />
  </SvgWrap>
);

const SketchPenIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M15.8 4.4l3.8 3.8c-3.4 3.5-7 7.1-10.5 10.6l-4.6 1 1-4.6c3.5-3.6 6.9-7.2 10.3-10.8z" />
    <path d="M13.6 6.8l3.6 3.6" />
  </SvgWrap>
);

const SketchHighlighterIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M14.2 4.2l5.2 5.2-7.6 7.7-5.2-5.2 7.6-7.7z" />
    <path d="M6.6 11.9l-2.3 5.7 5.6-2.4" />
    <path d="M4.5 20.2h15" />
  </SvgWrap>
);

const SketchStickyIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M4.5 4.4c5.1-.2 10.2-.2 15.1.1.2 3.8.2 7.6.1 10.5l-4.7 4.7c-3.4.1-7 .1-10.5-.1-.2-5-.2-10.1 0-15.2z" />
    <path d="M14.8 19.6c0-1.7.1-3.3.2-4.7 1.5-.1 3.1-.1 4.6-.1" />
  </SvgWrap>
);

const SketchTextIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M5.5 19.2c2.1-5.1 4.3-10.1 6.5-15 2.1 5 4.4 10 6.5 15" />
    <path d="M8.1 14.3c2.6-.2 5.3-.2 7.9 0" />
  </SvgWrap>
);

const SketchStepIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M12.2 3.3c5-.2 8.7 3.7 8.6 8.7-.1 4.9-3.9 8.7-8.8 8.6-4.9-.1-8.8-3.8-8.7-8.7.1-4.8 3.9-8.4 8.9-8.6z" />
    <path d="M10.4 9.3c.7-.6 1.4-1.2 2-1.7-.1 3-.1 6 0 9" />
    <path d="M10.1 16.6c1.5-.1 3-.1 4.5 0" />
  </SvgWrap>
);

const SketchMosaicIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p} strokeWidth={1.75}>
    <path d="M4 4.3c5.3-.3 10.8-.2 16 .1.3 5.2.2 10.4-.1 15.4-5.2.3-10.6.2-15.8-.1-.3-5.1-.3-10.3-.1-15.4z" />
    <rect x="6.2" y="6.2" width="3.8" height="3.8" rx="0.6" fill="currentColor" stroke="none" />
    <rect x="14" y="6.2" width="3.8" height="3.8" rx="0.6" fill="currentColor" stroke="none" />
    <rect x="10.1" y="10.1" width="3.8" height="3.8" rx="0.6" fill="currentColor" stroke="none" />
    <rect x="6.2" y="14" width="3.8" height="3.8" rx="0.6" fill="currentColor" stroke="none" />
    <rect x="14" y="14" width="3.8" height="3.8" rx="0.6" fill="currentColor" stroke="none" />
  </SvgWrap>
);

const SketchEraserIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M7.2 19.4l-3.4-3.4c-.8-.8-.8-2 0-2.8l7.9-7.9c.8-.8 2.1-.8 2.9 0l5.4 5.4c.8.8.8 2 0 2.8l-5.8 5.9H7.2z" />
    <path d="M9.6 8.4l6.2 6.2" />
    <path d="M13.5 19.4h6.8" />
  </SvgWrap>
);

const SketchUndoIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M8.6 6.2L4.2 10.4l4.5 4.3" />
    <path d="M4.8 10.4h8.6c3.7 0 6.2 2.2 6.2 5.3 0 1.4-.5 2.5-1.4 3.3" />
  </SvgWrap>
);

const SketchRedoIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M15.4 6.2l4.4 4.2-4.5 4.3" />
    <path d="M19.2 10.4h-8.6c-3.7 0-6.2 2.2-6.2 5.3 0 1.4.5 2.5 1.4 3.3" />
  </SvgWrap>
);

const SketchTranslateIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M4.5 6.8c3-.2 6-.2 9 0" />
    <path d="M9 4.5v2.2" />
    <path d="M11.6 6.8c-.9 3.1-2.8 5.6-5.9 7.3" />
    <path d="M6.8 9.2c1.4 1.8 3.2 3.3 5.2 4.3" />
    <path d="M13.3 19.3l3.1-7.8 3.2 7.8" />
    <path d="M14.3 16.6h4.2" />
  </SvgWrap>
);

const SketchPinIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M14.2 4.2l5.6 5.6-2.4 2.2-1.8-.6-3.2 3.2.5 2.4-1.8 1.8-3.6-3.6-3.3 3.4 3.4-3.3-3.6-3.6 1.8-1.8 2.4.5 3.2-3.2-.6-1.8 2.4-2.2z" />
  </SvgWrap>
);

const SketchDownloadIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M12.1 4.2c-.1 3.7-.1 7.4 0 11.1" />
    <path d="M7.6 11.2c1.5 1.6 3 3.1 4.5 4.4 1.5-1.4 3-2.9 4.4-4.4" />
    <path d="M4.8 18.8c4.8.3 9.7.3 14.5 0" />
  </SvgWrap>
);

const SketchCopyIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M8.8 8.6c3.7-.2 7.4-.2 10.9.1.2 3.7.2 7.4-.1 10.9-3.6.2-7.3.2-10.9-.1-.2-3.6-.2-7.2.1-10.9z" />
    <path d="M6.2 15.2c-.4-.1-1.3-.1-1.7-.2-.2-3.6-.2-7.3.1-10.8 3.6-.2 7.2-.2 10.7.1.1.5.1 1.2.1 1.7" />
  </SvgWrap>
);

const SketchCloseIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p}>
    <path d="M6.2 6.2c3.8 3.9 7.8 7.8 11.6 11.6" />
    <path d="M17.8 6.3c-3.9 3.8-7.8 7.8-11.6 11.5" />
  </SvgWrap>
);

const SketchCheckIcon: React.FC<SketchIconProps> = (p) => (
  <SvgWrap {...p} strokeWidth={2.1}>
    <path d="M4.8 12.6c1.9 2 3.7 3.9 5.3 5.5 3-4.1 6.1-8.2 9.3-12.2" />
  </SvgWrap>
);

export const FloatingToolbar: React.FC<FloatingToolbarProps> = ({
  rect,
  viewportWidth,
  viewportHeight,
  language,
  translationEnabled,
  busy,
  translating,
  translationActive,
  hasTranslation,
  activeTool,
  selectedElementKind,
  style,
  nextStepNumber,
  onSelectTool,
  onChangeStyle,
  onResetStepNumber,
  onTranslate,
  onUndo,
  onRedo,
  onPin,
  onCopy,
  onSave,
  onRecord,
  recordingTooSmall,
  onCancel,
}) => {
  const t = getMessages(language);
  const recording = getRecordingMessages(language);
  const recordLabel = recordingTooSmall ? recording.errors.recordingTooSmall : recording.record;
  const toolbarRef = useRef<HTMLDivElement>(null);
  const [toolbarWidth, setToolbarWidth] = useState<number>(0);

  // Commit any active Excalidraw textarea cleanly before firing toolbar actions
  // so the very first click ALWAYS registers reliably.
  const runAction = (fn: () => void) => {
    const activeEl = document.activeElement as HTMLElement | null;
    if (activeEl && (activeEl.tagName === "TEXTAREA" || activeEl.tagName === "INPUT")) {
      activeEl.blur();
    }
    fn();
  };

  const stopToolbarPointer = (e: React.PointerEvent) => {
    e.stopPropagation();
  };

  const stopToolbarMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  useLayoutEffect(() => {
    if (toolbarRef.current) {
      setToolbarWidth(toolbarRef.current.offsetWidth);
    }
  }, []);

  let placedAbove = false;
  let top = rect.y + rect.height + TOOLBAR_GAP;
  if (top + TOOLBAR_HEIGHT > viewportHeight - 12) {
    const aboveTop = rect.y - TOOLBAR_HEIGHT - TOOLBAR_GAP;
    if (aboveTop >= 12) {
      top = aboveTop;
      placedAbove = true;
    } else {
      top = Math.max(12, rect.y + rect.height - TOOLBAR_HEIGHT - 12);
    }
  }

  const effectiveWidth = toolbarWidth || 680;
  let left = rect.x + rect.width - effectiveWidth;
  if (left < 12) {
    left = 12;
  }
  if (left + effectiveWidth > viewportWidth - 12) {
    left = Math.max(12, viewportWidth - effectiveWidth - 12);
  }

  const styleTargetTool =
    activeTool === "selection" ? selectedElementKind : activeTool;
  const showStylePopover =
    styleTargetTool !== null &&
    styleTargetTool !== "selection" &&
    styleTargetTool !== "eraser";
  const isHighlighter = styleTargetTool === "highlighter";
  const isText = styleTargetTool === "text";
  const isSticky = styleTargetTool === "sticky";
  const isStep = styleTargetTool === "step";
  const isMosaic = styleTargetTool === "mosaic";
  const colorPalette = isHighlighter ? HIGHLIGHTER_COLORS : STANDARD_COLORS;

  const mosaicPatternLabel = (id: MosaicPattern) => {
    switch (id) {
      case "pixel":
        return t.mosaicPatternPixel;
      case "zebra":
        return t.mosaicPatternZebra;
      case "mushroom":
        return t.mosaicPatternMushroom;
      case "confetti":
        return t.mosaicPatternConfetti;
      case "hatch":
        return t.mosaicPatternHatch;
    }
  };

  let popoverTop = placedAbove
    ? top - POPOVER_HEIGHT - 8
    : top + TOOLBAR_HEIGHT + 8;
  if (popoverTop + POPOVER_HEIGHT > viewportHeight - 8) {
    popoverTop = top - POPOVER_HEIGHT - 8;
  }
  if (popoverTop < 8) {
    popoverTop = top + TOOLBAR_HEIGHT + 8;
  }

  const drawTools: Array<{
    id: AnnotationTool;
    icon: React.FC<SketchIconProps>;
    label: string;
  }> = [
    { id: "selection", icon: SketchSelectIcon, label: t.toolSelect },
    { id: "rectangle", icon: SketchRectIcon, label: t.toolRect },
    { id: "ellipse", icon: SketchEllipseIcon, label: t.toolEllipse },
    { id: "arrow", icon: SketchArrowIcon, label: t.toolArrow },
    { id: "line", icon: SketchLineIcon, label: t.toolLine },
    { id: "freedraw", icon: SketchPenIcon, label: t.toolPen },
    { id: "highlighter", icon: SketchHighlighterIcon, label: t.toolHighlighter },
    { id: "sticky", icon: SketchStickyIcon, label: t.toolSticky },
    { id: "text", icon: SketchTextIcon, label: t.toolText },
    { id: "step", icon: SketchStepIcon, label: t.toolStep },
    { id: "mosaic", icon: SketchMosaicIcon, label: t.toolMosaic },
    { id: "eraser", icon: SketchEraserIcon, label: t.toolEraser },
  ];

  return (
    <>
      {showStylePopover && (
        <div
          className="style-popover"
          style={{ left, top: popoverTop }}
          onPointerDown={stopToolbarPointer}
          onMouseDown={stopToolbarMouseDown}
          onDoubleClick={(e) => e.stopPropagation()}
        >
          {isMosaic ? (
            <>
              <div className="style-group">
                {MOSAIC_PATTERNS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`mosaic-swatch ${p.swatchClass} ${
                      style.mosaicPattern === p.id ? "mosaic-swatch--active" : ""
                    }`}
                    title={mosaicPatternLabel(p.id)}
                    onClick={() => runAction(() => onChangeStyle({ mosaicPattern: p.id }))}
                  />
                ))}
              </div>
              <div className="toolbar-divider" />
              <div className="style-group">
                {MOSAIC_SIZES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    className={`roughness-btn ${
                      style.mosaicBlockSize === m.value ? "roughness-btn--active" : ""
                    }`}
                    onClick={() => runAction(() => onChangeStyle({ mosaicBlockSize: m.value }))}
                  >
                    {m.value === 8 ? t.mosaicFine : m.value === 14 ? t.mosaicMedium : t.mosaicCoarse}
                  </button>
                ))}
              </div>
            </>
          ) : isSticky ? (
            <>
              <div className="style-group">
                <span className="style-group-label">{t.stickyTextColorLabel}</span>
                {STICKY_TEXT_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`color-swatch ${
                      style.strokeColor.toLowerCase() === c.value.toLowerCase()
                        ? "color-swatch--active"
                        : ""
                    }`}
                    style={{ backgroundColor: c.value }}
                    title={c.label}
                    onClick={() => runAction(() => onChangeStyle({ strokeColor: c.value }))}
                  />
                ))}
              </div>
              <div className="toolbar-divider" />
              <div className="style-group">
                <span className="style-group-label">{t.stickyBgColorLabel}</span>
                {STICKY_BG_COLORS.map((c) => (
                  <button
                    key={c.value}
                    type="button"
                    className={`color-swatch color-swatch--card ${
                      style.backgroundColor.toLowerCase() === c.value.toLowerCase()
                        ? "color-swatch--active"
                        : ""
                    }`}
                    style={{ backgroundColor: c.value, borderColor: c.border }}
                    title={c.label}
                    onClick={() =>
                      runAction(() => onChangeStyle({ backgroundColor: c.value }))
                    }
                  />
                ))}
              </div>
            </>
          ) : (
            <div className="style-group">
              {colorPalette.map((c) => (
                <button
                  key={c.value}
                  type="button"
                  className={`color-swatch ${
                    style.strokeColor.toLowerCase() === c.value.toLowerCase()
                      ? "color-swatch--active"
                      : ""
                  }`}
                  style={{ backgroundColor: c.value }}
                  title={c.label}
                  onClick={() => runAction(() => onChangeStyle({ strokeColor: c.value }))}
                />
              ))}
            </div>
          )}

          {activeTool === "step" && (
            <>
              <div className="toolbar-divider" />
              <span className="step-indicator">{t.nextStepLabel(nextStepNumber)}</span>
              <button
                type="button"
                className="roughness-btn"
                title={t.resetToOne}
                onClick={() => runAction(onResetStepNumber)}
              >
                {t.resetToOne}
              </button>
            </>
          )}

          {!isText && !isSticky && !isStep && !isMosaic && (
            <>
              <div className="toolbar-divider" />
              <div className="style-group">
                {STROKE_WIDTHS.map((w) => (
                  <button
                    key={w.value}
                    type="button"
                    className={`stroke-btn ${
                      style.strokeWidth === w.value ? "stroke-btn--active" : ""
                    }`}
                    title={`线宽：${w.label}`}
                    onClick={() => runAction(() => onChangeStyle({ strokeWidth: w.value }))}
                  >
                    <span
                      className="stroke-dot"
                      style={{ width: w.dotSize, height: w.dotSize }}
                    />
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      <div
        ref={toolbarRef}
        className="floating-toolbar"
        style={{ left, top, visibility: toolbarWidth ? "visible" : "hidden" }}
        onPointerDown={stopToolbarPointer}
        onMouseDown={stopToolbarMouseDown}
        onDoubleClick={(e) => e.stopPropagation()}
      >
        <div className="toolbar-group">
          {drawTools.map(({ id, icon: Icon, label }) => (
            <button
              key={id}
              type="button"
              className={`toolbar-btn ${
                activeTool === id ? "toolbar-btn--active" : ""
              }`}
              title={label}
              disabled={busy}
              onClick={() => runAction(() => onSelectTool(id))}
            >
              <Icon />
            </button>
          ))}
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolUndo}
            disabled={busy}
            onClick={() => runAction(onUndo)}
          >
            <SketchUndoIcon />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolRedo}
            disabled={busy}
            onClick={() => runAction(onRedo)}
          >
            <SketchRedoIcon />
          </button>
        </div>

        <div className="toolbar-divider" />

        <div className="toolbar-group">
          {translationEnabled && (
            <button
              type="button"
              className={`toolbar-btn ${
                translationActive ? "toolbar-btn--active" : ""
              } ${translating ? "toolbar-btn--loading" : ""}`}
              title={hasTranslation ? t.toolToggleTranslation : t.toolTranslate}
              disabled={busy || translating}
              onClick={() => runAction(onTranslate)}
            >
              <SketchTranslateIcon />
            </button>
          )}
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolPin}
            disabled={busy}
            onClick={() => runAction(onPin)}
          >
            <SketchPinIcon />
          </button>
          {onRecord && (
            <span className="toolbar-record" title={recordLabel}>
              <button
                type="button"
                className="toolbar-btn"
                aria-label={recordLabel}
                disabled={busy || recordingTooSmall}
                onClick={() => runAction(onRecord)}
              >
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none"
                  stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"
                  aria-hidden="true">
                  <path d="M4 7c2-.5 8-.7 11 0l.2 10.2c-3.8.5-8.5.4-11.2-.1C3.4 14 3.4 10 4 7Z M15.4 10.5l5-3 .2 9-5.1-3" />
                  <circle cx="8.5" cy="12" r="1.4" fill="currentColor" stroke="none" />
                </svg>
              </button>
            </span>
          )}
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolSave}
            disabled={busy}
            onClick={() => runAction(onSave)}
          >
            <SketchDownloadIcon />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolCopy}
            disabled={busy}
            onClick={() => runAction(onCopy)}
          >
            <SketchCopyIcon />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolCancel}
            disabled={busy}
            onClick={() => runAction(onCancel)}
          >
            <SketchCloseIcon />
          </button>
          <button
            type="button"
            className="toolbar-btn"
            title={t.toolDone}
            disabled={busy}
            onClick={() => runAction(onCopy)}
          >
            <SketchCheckIcon />
          </button>
        </div>
      </div>
    </>
  );
};
