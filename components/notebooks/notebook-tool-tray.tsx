"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Circle,
  GripVertical,
  Minus,
  Redo2,
  Shapes,
  Square,
  StickyNote,
  Undo2,
} from "lucide-react";

export type DrawingTool = "pen" | "pencil" | "highlighter" | "eraser";
export type NotebookTool =
  | DrawingTool
  | "select"
  | "hand"
  | "lasso"
  | "text"
  | "sticky"
  | "shape";
export type ToolSettings = Record<DrawingTool, { color: string; size: number; opacity: number }>;
export type ShapeKind = "rectangle" | "ellipse" | "line" | "arrow";
export type EraserMode = "stroke" | "pixel";
type DockPosition = "bottom" | "left" | "right";

const DOCK_POSITION_STORAGE_KEY = "notebook-tool-tray-position";

const COLORS = ["#28372d", "#52765b", "#5d78b5", "#c65f58", "#e7a83e", "#8d66aa", "#d66c9e"];
const SHAPES = [
  ["rectangle", "Rectangle", Square],
  ["ellipse", "Ellipse", Circle],
  ["line", "Line", Minus],
  ["arrow", "Arrow", ArrowRight],
] as const;

const DRAWING_TOOLS: { id: DrawingTool | "lasso"; label: string; shortcut: string }[] = [
  { id: "pen", label: "Pen", shortcut: "P" },
  { id: "pencil", label: "Pencil", shortcut: "B" },
  { id: "highlighter", label: "Highlighter", shortcut: "H" },
  { id: "eraser", label: "Eraser", shortcut: "E" },
  { id: "lasso", label: "Lasso", shortcut: "L" },
];

function PhysicalTool({
  id,
  color,
  active,
}: {
  id: DrawingTool | "lasso";
  color: string;
  active: boolean;
}) {
  const gradientId = `tray-${id}-barrel`;
  return (
    <svg
      className={`notebook-tool-object notebook-tool-object--${id}${active ? " is-raised" : ""}`}
      viewBox="0 0 96 40"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity=".96" />
          <stop offset=".32" stopColor={color} />
          <stop offset=".58" stopColor={color} stopOpacity=".78" />
          <stop offset="1" stopColor="#17221a" stopOpacity=".9" />
        </linearGradient>
        <linearGradient id={`${gradientId}-metal`} x1="0" x2="1" y1="0" y2="1">
          <stop stopColor="#f8f6e9" />
          <stop offset=".45" stopColor="#aeb6ac" />
          <stop offset=".72" stopColor="#fff" />
          <stop offset="1" stopColor="#8b948b" />
        </linearGradient>
        <filter id={`${gradientId}-shadow`} x="-20%" y="-80%" width="140%" height="260%">
          <feGaussianBlur stdDeviation="1.8" />
        </filter>
      </defs>
      <ellipse cx="48" cy="33" rx="35" ry="3" fill="#121a14" opacity=".24" filter={`url(#${gradientId}-shadow)`} />
      {id === "lasso" ? (
        <>
          <path d="M22 22c4-13 22-18 37-13 14 5 17 20 7 24-7 3-13-3-9-8 3-4 9-2 10 2" fill="none" stroke={`url(#${gradientId}-metal)`} strokeWidth="2.7" strokeLinecap="round" />
          <path d="M22 22c4-13 22-18 37-13 14 5 17 20 7 24-7 3-13-3-9-8" fill="none" stroke="#fff" strokeWidth=".7" opacity=".75" />
          <path d="M65 23l12 8" stroke="#a9b0a7" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M75 30l4 4" stroke="#516353" strokeWidth="4" strokeLinecap="round" />
        </>
      ) : (
        <g transform="translate(48 20) rotate(-13) translate(-48 -20)">
          {id === "pencil" ? (
            <>
              <path d="M12 14h62v12H12z" fill={`url(#${gradientId})`} />
              <path d="M12 14h62v2H12z" fill="#fff" opacity=".42" />
              <path d="M12 14l-9 6 9 6z" fill="#e1c49b" />
              <path d="M5 20l7-1v3z" fill="#37352f" />
              <path d="M74 14l9 6-9 6z" fill="#d2a27b" />
              <path d="M81 20l2-1v2z" fill="#6c5545" />
              <path d="M74 14h3v12h-3z" fill="#d5d9d1" />
            </>
          ) : id === "highlighter" ? (
            <>
              <rect x="14" y="13" width="60" height="14" rx="6" fill={`url(#${gradientId})`} />
              <path d="M19 15h49" stroke="#fff" strokeWidth="2" opacity=".42" strokeLinecap="round" />
              <path d="M13 14h12v12H13z" fill="#f3edc8" opacity=".9" />
              <path d="M14 15h11v10H14z" fill={color} opacity=".82" />
              <path d="M74 16h6v8h-6z" fill="#d4d8cf" />
            </>
          ) : id === "eraser" ? (
            <>
              <path d="M27 12h43a6 6 0 0 1 6 6v4a6 6 0 0 1-6 6H27l-12-8z" fill={`url(#${gradientId})`} />
              <path d="M27 12l12 16" stroke="#fff" strokeWidth="2" opacity=".45" />
              <path d="M15 20l12-8 12 16-12 8z" transform="translate(0 -8)" fill="#f2b5a4" />
              <path d="M41 25h27" stroke="#fff" strokeWidth="1.3" opacity=".3" strokeLinecap="round" />
            </>
          ) : (
            <>
              <path d="M16 14h57v12H16z" fill={`url(#${gradientId})`} />
              <path d="M16 15h55" stroke="#fff" strokeWidth="2" opacity=".45" strokeLinecap="round" />
              <path d="M73 14l9 6-9 6z" fill={`url(#${gradientId}-metal)`} />
              <path d="M82 20l5-2v4z" fill="#4a514b" />
              <path d="M20 14v12" stroke="#e0e5dc" strokeWidth="2" />
              <path d="M34 14v12" stroke="#19241d" strokeWidth="1" opacity=".35" />
            </>
          )}
        </g>
      )}
    </svg>
  );
}

export function NotebookToolTray({
  tool,
  setTool,
  settings,
  setSettings,
  eraserMode,
  setEraserMode,
  stickyColor,
  setStickyColor,
  shapeKind,
  setShapeKind,
  canUndo,
  canRedo,
  undo,
  redo,
}: {
  tool: NotebookTool;
  setTool: (tool: NotebookTool) => void;
  settings: ToolSettings;
  setSettings: (tool: DrawingTool, value: ToolSettings[DrawingTool]) => void;
  eraserMode: EraserMode;
  setEraserMode: (mode: EraserMode) => void;
  stickyColor: string;
  setStickyColor: (color: string) => void;
  shapeKind: ShapeKind;
  setShapeKind: (shape: ShapeKind) => void;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
}) {
  const [openPopover, setOpenPopover] = useState<string | null>(null);
  const [dockPosition, setDockPosition] = useState<DockPosition>("bottom");
  const [isDragging, setIsDragging] = useState(false);
  const [hasLoadedDockPosition, setHasLoadedDockPosition] = useState(false);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      try {
        const storedPosition = window.localStorage.getItem(DOCK_POSITION_STORAGE_KEY);
        if (storedPosition === "bottom" || storedPosition === "left" || storedPosition === "right") {
          setDockPosition(storedPosition);
        }
      } catch (error) {
        console.error("Unable to load drawing toolbar position.", error);
      } finally {
        setHasLoadedDockPosition(true);
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (!hasLoadedDockPosition) return;
    try {
      window.localStorage.setItem(DOCK_POSITION_STORAGE_KEY, dockPosition);
    } catch (error) {
      console.error("Unable to save drawing toolbar position.", error);
    }
  }, [dockPosition, hasLoadedDockPosition]);

  function finishDragging(clientX: number) {
    if (clientX <= 104) {
      setDockPosition("left");
    } else if (clientX >= window.innerWidth - 104) {
      setDockPosition("right");
    }
    setIsDragging(false);
  }

  function cycleDockPosition() {
    setDockPosition((current) => current === "bottom" ? "left" : current === "left" ? "right" : "bottom");
  }

  function chooseTool(id: DrawingTool | "lasso") {
    if (id === "lasso") {
      setTool(id);
      setOpenPopover(null);
      return;
    }
    if (tool === id) {
      setOpenPopover((open) => open === id ? null : id);
    } else {
      setTool(id);
      setOpenPopover(id);
    }
  }

  function updateSetting(id: DrawingTool, change: Partial<ToolSettings[DrawingTool]>) {
    setSettings(id, { ...settings[id], ...change });
  }

  return (
    <>
      {isDragging && (
        <>
          <div className="notebook-tool-tray-dropzone notebook-tool-tray-dropzone--left" aria-hidden="true"><span>DOCK LEFT</span></div>
          <div className="notebook-tool-tray-dropzone notebook-tool-tray-dropzone--right" aria-hidden="true"><span>DOCK RIGHT</span></div>
        </>
      )}
      <div className={`notebook-tool-tray${dockPosition === "bottom" ? "" : ` is-docked-${dockPosition}`}`} role="toolbar" aria-label="Drawing tools">
        <button
          type="button"
          className="notebook-tool-tray-drag-handle"
          aria-label="Move drawing toolbar: drag to the left or right edge, or use arrow keys"
          title="Drag to the left or right edge to dock"
          onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setIsDragging(true);
          }}
          onPointerUp={(event) => finishDragging(event.clientX)}
          onPointerCancel={() => setIsDragging(false)}
          onClick={(event) => {
            if (event.detail === 0) cycleDockPosition();
          }}
          onKeyDown={(event) => {
            if (event.key === "ArrowLeft") {
              event.preventDefault();
              setDockPosition("left");
            } else if (event.key === "ArrowRight") {
              event.preventDefault();
              setDockPosition("right");
            } else if (event.key === "ArrowDown") {
              event.preventDefault();
              setDockPosition("bottom");
            }
          }}
        >
          <GripVertical size={15} aria-hidden="true" />
        </button>
      <span className="notebook-tool-tray-label">PENCIL CASE</span>
      <div className="notebook-tool-tray-objects">
        {DRAWING_TOOLS.map(({ id, label, shortcut }) => {
          const active = tool === id;
          const color = id === "lasso" ? "#a7b0a6" : settings[id].color;
          return (
            <div className={`notebook-tray-tool-wrap${active ? " is-active" : ""}`} key={id}>
              <button
                type="button"
                className={`notebook-tray-tool${active ? " is-active" : ""}`}
                aria-label={`${label} tool (${shortcut})`}
                aria-pressed={active}
                title={`${label} · ${shortcut}${active && id !== "lasso" ? " · click for settings" : ""}`}
                onClick={() => chooseTool(id)}
              >
                <PhysicalTool id={id} color={color} active={active} />
                <span>{label}</span>
                <kbd>{shortcut}</kbd>
              </button>
              {openPopover === id && tool === id && id !== "lasso" && (
                <div className="notebook-tool-popover" role="group" aria-label={`${label} settings`}>
                  <div className="notebook-tool-popover-heading">
                    <strong>{label} settings</strong>
                    <span>{settings[id].size}px</span>
                  </div>
                  <div className="notebook-tool-swatches" aria-label="Tool colour">
                    {COLORS.map((color) => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Set ${label.toLowerCase()} colour ${color}`}
                        aria-pressed={settings[id].color === color}
                        className={settings[id].color === color ? "is-current" : ""}
                        style={{ backgroundColor: color }}
                        onClick={() => updateSetting(id, { color })}
                      />
                    ))}
                    <label className="notebook-custom-color" title="Choose a custom colour">
                      <input
                        type="color"
                        aria-label={`Choose custom ${label.toLowerCase()} colour`}
                        value={settings[id].color}
                        onChange={(event) => updateSetting(id, { color: event.currentTarget.value })}
                      />
                      <span>+</span>
                    </label>
                  </div>
                  <label className="notebook-tool-slider">
                    <span><span>Thickness</span><strong>{settings[id].size}px</strong></span>
                    <input
                      type="range"
                      min="1"
                      max={id === "highlighter" ? "38" : id === "eraser" ? "44" : "24"}
                      value={settings[id].size}
                      aria-label={`${label} thickness`}
                      onChange={(event) => updateSetting(id, { size: Number(event.currentTarget.value) })}
                    />
                    <span className="notebook-tool-thickness-preview">
                      <i style={{ height: Math.max(2, settings[id].size / 3), backgroundColor: settings[id].color }} />
                      <i style={{ height: Math.max(3, settings[id].size / 1.7), backgroundColor: settings[id].color, opacity: id === "highlighter" ? settings[id].opacity : 1 }} />
                      <i style={{ height: Math.max(4, settings[id].size), backgroundColor: settings[id].color }} />
                    </span>
                  </label>
                  {id === "highlighter" && (
                    <label className="notebook-tool-slider">
                      <span><span>Opacity</span><strong>{Math.round(settings[id].opacity * 100)}%</strong></span>
                      <input
                        type="range"
                        min=".12"
                        max=".72"
                        step=".04"
                        value={settings[id].opacity}
                        aria-label="Highlighter opacity"
                        onChange={(event) => updateSetting(id, { opacity: Number(event.currentTarget.value) })}
                      />
                    </label>
                  )}
                  {id === "eraser" && (
                    <div className="notebook-eraser-modes" aria-label="Eraser mode">
                      {(["stroke", "pixel"] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          className={eraserMode === mode ? "is-selected" : ""}
                          aria-pressed={eraserMode === mode}
                          onClick={() => setEraserMode(mode)}
                        >
                          {mode === "stroke" ? "Stroke" : "Pixel"}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <span className="notebook-tool-tray-divider" aria-hidden="true" />
      <div className="notebook-tray-shape-wrap">
        <button
          type="button"
          className={`notebook-tray-action${tool === "shape" ? " is-active" : ""}`}
          aria-label="Shapes tool"
          aria-pressed={tool === "shape"}
          title={`Shapes · S · ${shapeKind}`}
          onClick={() => {
            setTool("shape");
            setOpenPopover((open) => open === "shape" ? null : "shape");
          }}
        >
          <Shapes size={18} aria-hidden="true" /><span>Shapes</span>
        </button>
        {openPopover === "shape" && tool === "shape" && (
          <div className="notebook-tool-popover notebook-tool-popover--compact" role="group" aria-label="Choose shape">
            <strong>Shape</strong>
            {SHAPES.map(([kind, label, Icon]) => (
              <button
                key={kind}
                type="button"
                className={shapeKind === kind ? "is-selected" : ""}
                onClick={() => { setShapeKind(kind); setTool("shape"); setOpenPopover(null); }}
              >
                <Icon size={15} aria-hidden="true" />{label}
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="notebook-tray-sticky-wrap">
        <button
          type="button"
          className={`notebook-tray-action${tool === "sticky" ? " is-active" : ""}`}
          aria-label="Sticky note tool"
          aria-pressed={tool === "sticky"}
          title="Sticky note · N · click for colour"
          onClick={() => {
            if (tool === "sticky") setOpenPopover((open) => open === "sticky" ? null : "sticky");
            else { setTool("sticky"); setOpenPopover("sticky"); }
          }}
        >
          <StickyNote size={18} aria-hidden="true" /><span>Sticky</span>
        </button>
        {openPopover === "sticky" && tool === "sticky" && (
          <div className="notebook-tool-popover notebook-sticky-popover" role="group" aria-label="Sticky note colour">
            <strong>Sticky colour</strong>
            <div className="notebook-tool-swatches">
              {["#fff2a8", "#ffd9d3", "#d9f0df", "#dce9ff", "#f0ddff"].map((color) => (
                <button key={color} type="button" aria-label={`Set sticky colour ${color}`} aria-pressed={stickyColor === color} className={stickyColor === color ? "is-current" : ""} style={{ backgroundColor: color }} onClick={() => setStickyColor(color)} />
              ))}
            </div>
          </div>
        )}
      </div>
      <span className="notebook-tool-tray-divider" aria-hidden="true" />
      <div className="notebook-tray-history" aria-label="Edit history">
        <button type="button" aria-label="Undo" title="Undo · ⌘Z" disabled={!canUndo} onClick={undo}><Undo2 size={17} /></button>
        <button type="button" aria-label="Redo" title="Redo · ⇧⌘Z" disabled={!canRedo} onClick={redo}><Redo2 size={17} /></button>
      </div>
      </div>
    </>
  );
}
