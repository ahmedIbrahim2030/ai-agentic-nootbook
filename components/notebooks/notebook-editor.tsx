"use client";

import katex from "katex";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { PanelImperativeHandle } from "react-resizable-panels";
import { useTheme } from "next-themes";
import { AiSparklesIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  Code2,
  Copy,
  Download,
  File,
  Hand,
  ImagePlus,
  Link2,
  List,
  ListOrdered,
  MoreHorizontal,
  Moon,
  MousePointer2,
  PanelLeft,
  Plus,
  Share2,
  Sigma,
  Table2,
  Trash2,
  Type,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  NotebookExportDialog,
  NotebookShareDialog,
} from "@/components/notebooks/notebook-actions";
import {
  NOTEBOOK_TEMPLATES,
  isNotebookTemplateId,
  type NotebookTemplateId,
} from "@/lib/notebook-options";
import type {
  NotebookElement,
  NotebookElementData,
  NotebookElementKind,
  NotebookPageDocument,
} from "@/lib/notebook-elements";
import {
  addElementToolSchema,
  createPageToolSchema,
  updateElementToolSchema,
  type AgentAction,
  type AgentMessage,
  type AgentPreviewAction,
} from "@/lib/notebooks/elements";
import { createNotebookElement, markdownToElementInputs } from "@/lib/notebooks/element-factory";
import {
  NotebookToolTray,
  type DrawingTool,
  type EraserMode,
  type NotebookTool,
  type ShapeKind,
  type ToolSettings,
} from "@/components/notebooks/notebook-tool-tray";
import { AgentSidebar } from "@/components/notebooks/agent-sidebar";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";

type NotebookEditorProps = {
  notebook: {
    id: number;
    name: string;
    templateId: NotebookTemplateId;
    pages: NotebookPageDocument[];
    shareToken?: string;
    readOnly?: boolean;
  };
};

type SaveStatus = "saved" | "saving" | "error";
type Point = { x: number; y: number };
type StrokePoint = Point & { p: number };
type DrawingPreview = {
  pageId: string;
  tool: DrawingTool;
  color: string;
  size: number;
  opacity: number;
  points: StrokePoint[];
};
type Gesture = {
  mode: "move" | "resize" | "pan" | "lasso" | "draw" | "erase";
  start: Point;
  pageId?: string;
  elementId?: string;
  tool?: DrawingTool;
  points?: StrokePoint[];
  historyCaptured?: boolean;
  eraserMode?: EraserMode;
  eraserSize?: number;
  eraserPoints?: Point[];
  strokeSettings?: ToolSettings[DrawingTool];
  original?: Pick<NotebookElement, "x" | "y" | "width" | "height">;
  scrollLeft?: number;
  scrollTop?: number;
};

const PAGE_WIDTH = 760;
const PAGE_HEIGHT = 1000;
const STICKY_COLORS = ["#fff2a8", "#ffd9d3", "#d9f0df", "#dce9ff", "#f0ddff"];
const SUPPORTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"];
const TOOLS = [
  { id: "select", label: "Select", shortcut: "V", icon: MousePointer2 },
  { id: "hand", label: "Hand", shortcut: "Space", icon: Hand },
  { id: "text", label: "Text", shortcut: "T", icon: Type },
] as const;

const INITIAL_TOOL_SETTINGS: ToolSettings = {
  pen: { color: "#28372d", size: 3, opacity: 1 },
  pencil: { color: "#4b5148", size: 4, opacity: 1 },
  highlighter: { color: "#f0ca55", size: 22, opacity: 0.36 },
  eraser: { color: "#c5c9c2", size: 18, opacity: 1 },
};

function strokePaths(data: NotebookElementData): StrokePoint[][] {
  if (!Array.isArray(data.paths)) return [];
  return data.paths.flatMap((path) => {
    if (!Array.isArray(path)) return [];
    return [path.flatMap((point) => {
      if (
        typeof point !== "object" || point === null ||
        typeof (point as StrokePoint).x !== "number" ||
        typeof (point as StrokePoint).y !== "number"
      ) return [];
      const strokePoint = point as StrokePoint;
      return [{ x: strokePoint.x, y: strokePoint.y, p: typeof strokePoint.p === "number" ? strokePoint.p : 0.5 }];
    })];
  });
}

function StrokeGraphic({
  paths,
  tool,
  color,
  size,
  opacity,
  width,
  height,
}: {
  paths: StrokePoint[][];
  tool: DrawingTool;
  color: string;
  size: number;
  opacity: number;
  width: number;
  height: number;
}) {
  return (
    <svg
      className={`notebook-stroke-graphic notebook-stroke-graphic--${tool}`}
      viewBox={`0 0 ${Math.max(1, width)} ${Math.max(1, height)}`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <g opacity={tool === "highlighter" ? opacity : 1}>
        {paths.map((path, pathIndex) => {
          if (path.length === 1) {
            return <circle key={pathIndex} cx={path[0].x} cy={path[0].y} r={size / 2} fill={color} />;
          }
          return path.slice(1).map((point, index) => {
            const previous = path[index];
            const pressureSize = tool === "pen" ? size * (0.32 + ((previous.p + point.p) / 2) * 1.15) : size;
            return (
              <g key={`${pathIndex}-${index}`}>
                <line
                  x1={previous.x}
                  y1={previous.y}
                  x2={point.x}
                  y2={point.y}
                  stroke={color}
                  strokeWidth={pressureSize}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                {tool === "pencil" && (
                  <line
                    x1={previous.x}
                    y1={previous.y}
                    x2={point.x}
                    y2={point.y}
                    stroke="#fff"
                    strokeWidth={Math.max(0.7, size * 0.18)}
                    strokeDasharray="1 3"
                    strokeLinecap="round"
                    opacity=".28"
                  />
                )}
              </g>
            );
          });
        })}
      </g>
    </svg>
  );
}

function pointSegmentDistance(point: Point, start: Point, end: Point) {
  const deltaX = end.x - start.x;
  const deltaY = end.y - start.y;
  const lengthSquared = deltaX * deltaX + deltaY * deltaY;
  const projection = lengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, ((point.x - start.x) * deltaX + (point.y - start.y) * deltaY) / lengthSquared));
  return Math.hypot(point.x - (start.x + projection * deltaX), point.y - (start.y + projection * deltaY));
}

function distanceToPath(point: Point, path: Point[]) {
  if (path.length === 1) return Math.hypot(point.x - path[0].x, point.y - path[0].y);
  return Math.min(...path.slice(1).map((current, index) => pointSegmentDistance(point, path[index], current)));
}

function makeStrokeElement(
  points: StrokePoint[],
  tool: DrawingTool,
  settings: ToolSettings[DrawingTool],
): NotebookElement {
  const padding = Math.max(2, settings.size);
  const left = Math.max(0, Math.min(...points.map((point) => point.x)) - padding);
  const top = Math.max(0, Math.min(...points.map((point) => point.y)) - padding);
  const right = Math.min(PAGE_WIDTH, Math.max(...points.map((point) => point.x)) + padding);
  const bottom = Math.min(PAGE_HEIGHT, Math.max(...points.map((point) => point.y)) + padding);
  const width = Math.max(1, right - left);
  const height = Math.max(1, bottom - top);
  return {
    id: crypto.randomUUID(),
    kind: "stroke",
    x: left,
    y: top,
    width,
    height,
    data: {
      tool,
      color: settings.color,
      size: settings.size,
      opacity: settings.opacity,
      paths: [points.map((point) => ({
        x: Number((point.x - left).toFixed(2)),
        y: Number((point.y - top).toFixed(2)),
        p: Number(point.p.toFixed(3)),
      }))],
    },
  };
}

function eraseStrokes(
  elements: NotebookElement[],
  eraserPath: Point[],
  mode: EraserMode,
  radius: number,
) {
  let changed = false;
  const next = elements.flatMap((element) => {
    if (element.kind !== "stroke") return [element];
    const paths = strokePaths(element.data);
    const size = typeof element.data.size === "number" ? element.data.size : 2;
    if (mode === "stroke") {
      const intersects = paths.some((path) => {
        const absolutePath = path.map((point) => ({ x: point.x + element.x, y: point.y + element.y }));
        return eraserPath.some((eraserPoint) => distanceToPath(eraserPoint, absolutePath) <= radius + size / 2);
      });
      if (intersects) {
        changed = true;
        return [];
      }
      return [element];
    }

    let pathChanged = false;
    const remainingPaths: StrokePoint[][] = [];
    const originalPointCount = paths.reduce((total, path) => total + path.length, 0);
    const totalLength = paths.reduce((total, path) => total + path.slice(1).reduce((pathLength, point, index) => (
      pathLength + Math.hypot(point.x - path[index].x, point.y - path[index].y)
    ), 0), 0);
    const sampleSpacing = Math.max(4, totalLength / Math.max(1, 500 - originalPointCount));
    for (const path of paths) {
      let segment: StrokePoint[] = [];
      const samples = path.length ? [path[0]] : [];
      for (let index = 1; index < path.length; index += 1) {
        const start = path[index - 1];
        const end = path[index];
        const length = Math.hypot(end.x - start.x, end.y - start.y);
        const midpoint = { x: (start.x + end.x) / 2 + element.x, y: (start.y + end.y) / 2 + element.y };
        const nearEraser = distanceToPath(midpoint, eraserPath) <= radius + size / 2 + length / 2;
        const steps = nearEraser ? Math.ceil(length / sampleSpacing) : 1;
        for (let step = 1; step <= steps; step += 1) {
          const ratio = step / steps;
          samples.push({
            x: start.x + (end.x - start.x) * ratio,
            y: start.y + (end.y - start.y) * ratio,
            p: start.p + (end.p - start.p) * ratio,
          });
        }
      }
      for (const point of samples) {
        const absolute = { x: point.x + element.x, y: point.y + element.y };
        if (distanceToPath(absolute, eraserPath) <= radius + size / 2) {
          if (segment.length) remainingPaths.push(segment);
          segment = [];
          pathChanged = true;
        } else {
          segment.push(point);
        }
      }
      if (segment.length) remainingPaths.push(segment);
    }
    if (!pathChanged) return [element];
    changed = true;
    return remainingPaths.length
      ? [{ ...element, data: { ...element.data, paths: remainingPaths } }]
      : [];
  });
  return changed ? next : elements;
}

function getTemplateName(templateId: NotebookTemplateId) {
  return NOTEBOOK_TEMPLATES.find((template) => template.id === templateId)?.name
    ?? "Blank";
}

function isPlannerTemplate(templateId: NotebookTemplateId) {
  return templateId.includes("planner") ||
    templateId === "content-planning" ||
    templateId === "project-planning" ||
    templateId === "research" ||
    templateId === "technical-notes";
}

function clonePages(pages: NotebookPageDocument[]) {
  return JSON.parse(JSON.stringify(pages)) as NotebookPageDocument[];
}

function initialElement(
  kind: NotebookElementKind,
  x: number,
  y: number,
  extraData: NotebookElementData = {},
): NotebookElement {
  const dimensions: Record<NotebookElementKind, [number, number]> = {
    text: [300, 100],
    sticky: [205, 190],
    rectangle: [200, 125],
    ellipse: [190, 130],
    line: [210, 8],
    arrow: [210, 12],
    stroke: [100, 8],
    image: [250, 190],
    file: [250, 94],
    table: [310, 170],
    link: [310, 125],
    code: [330, 185],
    equation: [310, 95],
    list: [280, 150],
    "ordered-list": [280, 150],
    checklist: [280, 160],
  };
  const [width, height] = dimensions[kind];
  const defaults: Partial<Record<NotebookElementKind, NotebookElementData>> = {
    text: { text: "Type something…" },
    sticky: { text: "Your note…", color: STICKY_COLORS[0] },
    rectangle: { color: "#63836a" },
    ellipse: { color: "#63836a" },
    line: { color: "#405347" },
    arrow: { color: "#405347" },
    table: { cells: Array.from({ length: 9 }, () => "") },
    code: { text: "// Your code here", language: "javascript" },
    equation: { text: "E = mc^2" },
    list: { text: "First item\nSecond item" },
    "ordered-list": { text: "First item\nSecond item" },
    checklist: { text: "[ ] First task\n[ ] Second task" },
  };
  return {
    id: crypto.randomUUID(),
    kind,
    x: Math.max(0, Math.min(PAGE_WIDTH - width, x)),
    y: Math.max(40, Math.min(PAGE_HEIGHT - height, y)),
    width,
    height,
    data: { ...defaults[kind], ...extraData },
  };
}

function safeLink(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url : null;
  } catch {
    return null;
  }
}

function getVideoEmbed(url: URL) {
  if (url.hostname === "youtu.be") {
    const videoId = url.pathname.slice(1);
    return videoId ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}` : null;
  }
  if (url.hostname === "youtube.com" || url.hostname === "www.youtube.com" || url.hostname === "m.youtube.com") {
    const videoId = url.searchParams.get("v");
    return videoId ? `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}` : null;
  }
  if (url.hostname === "vimeo.com") {
    const videoId = url.pathname.split("/").filter(Boolean)[0];
    return videoId && /^\d+$/.test(videoId) ? `https://player.vimeo.com/video/${videoId}` : null;
  }
  return null;
}

function isEditableTarget(target: EventTarget | null) {
  return target instanceof HTMLElement &&
    (target.isContentEditable || target.closest("input, textarea, select, [contenteditable=true]") !== null);
}

function updatePageElements(
  pages: NotebookPageDocument[],
  pageId: string,
  update: (elements: NotebookElement[]) => NotebookElement[],
) {
  return pages.map((page) => page.id === pageId
    ? { ...page, elements: update(page.elements) }
    : page);
}

function applyAgentPreviewActions(
  pages: NotebookPageDocument[],
  actions: AgentPreviewAction[],
) {
  return actions.reduce<NotebookPageDocument[]>((current, action) => {
    if (action.type === "add_element") {
      return updatePageElements(current, action.pageId, (elements) => [...elements, action.element]);
    }
    if (action.type === "update_element") {
      const page = current.find((item) => item.elements.some((element) => element.id === action.elementId));
      if (!page) return current;
      return updatePageElements(current, page.id, (elements) =>
        elements.map((element) => element.id === action.elementId
          ? { ...element, data: { ...element.data, ...action.data } }
          : element),
      );
    }
    return [...current, action.page];
  }, pages);
}

function ElementContents({
  element,
  notebookId,
  shareToken,
  readOnly,
  onChange,
  onChecklistChange,
}: {
  element: NotebookElement;
  notebookId: number;
  shareToken?: string;
  readOnly: boolean;
  onChange: (data: NotebookElementData) => void;
  onChecklistChange: (index: number, checked: boolean) => void;
}) {
  const text = typeof element.data.text === "string" ? element.data.text : "";
  const textArea = (placeholder?: string) => (
    <textarea
      value={text}
      placeholder={placeholder}
      aria-label={`Edit ${element.kind}`}
      readOnly={readOnly}
      onChange={(event) => onChange({ ...element.data, text: event.currentTarget.value })}
    />
  );

  if (element.kind === "text") {
    return <div className="notebook-element-text">{textArea("Write a note…")}</div>;
  }
  if (element.kind === "sticky") {
    return (
      <div className="notebook-element-sticky" style={{ backgroundColor: String(element.data.color ?? STICKY_COLORS[0]) }}>
        {!readOnly && <div className="notebook-sticky-colors" aria-label="Sticky note color">
          {STICKY_COLORS.map((color) => (
            <button
              key={color}
              type="button"
              aria-label={`Set sticky color ${color}`}
              className={element.data.color === color ? "is-current" : ""}
              style={{ backgroundColor: color }}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onChange({ ...element.data, color })}
            />
          ))}
        </div>}
        {textArea("Your note…")}
      </div>
    );
  }
  if (element.kind === "stroke") {
    const tool = element.data.tool === "pencil" || element.data.tool === "highlighter"
      ? element.data.tool
      : "pen";
    return (
      <StrokeGraphic
        paths={strokePaths(element.data)}
        tool={tool}
        color={typeof element.data.color === "string" ? element.data.color : "#28372d"}
        size={typeof element.data.size === "number" ? element.data.size : 3}
        opacity={typeof element.data.opacity === "number" ? element.data.opacity : 1}
        width={element.width}
        height={element.height}
      />
    );
  }
  if (element.kind === "rectangle" || element.kind === "ellipse" || element.kind === "line" || element.kind === "arrow") {
    const shape = element.kind;
    return (
      <svg className="notebook-element-shape" viewBox={`0 0 ${element.width} ${element.height}`} aria-label={`${shape} shape`}>
        {shape === "rectangle" && <rect x="3" y="3" width={element.width - 6} height={element.height - 6} rx="3" />}
        {shape === "ellipse" && <ellipse cx={element.width / 2} cy={element.height / 2} rx={element.width / 2 - 3} ry={element.height / 2 - 3} />}
        {(shape === "line" || shape === "arrow") && (
          <line
            x1="2"
            y1={element.height / 2}
            x2={element.width - (shape === "arrow" ? 9 : 2)}
            y2={element.height / 2}
            markerEnd={shape === "arrow" ? `url(#notebook-arrowhead-${element.id})` : undefined}
          />
        )}
        <defs>
          <marker id={`notebook-arrowhead-${element.id}`} markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L7,3 z" />
          </marker>
        </defs>
      </svg>
    );
  }
  if (element.kind === "image" || element.kind === "file") {
    const assetUrl = `/api/notebooks/${notebookId}/assets/${String(element.data.assetId ?? "")}${shareToken ? `?share=${encodeURIComponent(shareToken)}` : ""}`;
    if (element.kind === "image") {
      return (
        <img
          className="notebook-element-image"
          src={assetUrl}
          alt={String(element.data.fileName ?? "Uploaded image")}
          draggable={false}
        />
      );
    }
    return (
      <a className="notebook-file-card" href={assetUrl} download={String(element.data.fileName ?? "download")}>
        <File size={23} aria-hidden="true" />
        <span><strong>{String(element.data.fileName ?? "Download file")}</strong><small>{Math.ceil(Number(element.data.size ?? 0) / 1024)} KB · Download</small></span>
        <Download size={17} aria-hidden="true" />
      </a>
    );
  }
  if (element.kind === "link") {
    const url = safeLink(String(element.data.url ?? ""));
    if (!url) {
      return <div className="notebook-link-preview"><strong>Invalid link</strong><span>Only HTTP and HTTPS links are supported.</span></div>;
    }
    const video = getVideoEmbed(url);
    const isImage = /\.(png|jpe?g|gif|webp|avif)(?:$|[?#])/i.test(url.pathname + url.search);
    if (video) {
      return (
        <div className="notebook-link-video">
          <iframe src={video} title={String(element.data.title ?? "Video preview")} allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerPolicy="strict-origin-when-cross-origin" allowFullScreen />
          <a href={url.href} target="_blank" rel="noreferrer">{String(element.data.title ?? url.hostname)}</a>
        </div>
      );
    }
    if (isImage) {
      return (
        <a className="notebook-link-image" href={url.href} target="_blank" rel="noreferrer">
          <img src={url.href} alt={String(element.data.title ?? "Linked image")} />
          <span>{String(element.data.title ?? url.hostname)}</span>
        </a>
      );
    }
    return (
      <a className="notebook-link-preview" href={url.href} target="_blank" rel="noreferrer">
        <Link2 size={20} aria-hidden="true" />
        <span><strong>{String(element.data.title ?? url.hostname)}</strong><small>{url.hostname}</small><small>{url.href}</small></span>
        <ArrowRight size={16} aria-hidden="true" />
      </a>
    );
  }
  if (element.kind === "table") {
    const cells = Array.isArray(element.data.cells) ? element.data.cells.map(String) : Array.from({ length: 9 }, () => "");
    const columns = typeof element.data.columns === "number"
      ? Math.max(1, Math.min(6, element.data.columns))
      : 3;
    const rows = typeof element.data.rows === "number"
      ? Math.max(1, Math.min(12, element.data.rows))
      : 3;
    return (
      <table className="notebook-element-table" aria-label="Editable table">
        <tbody>
          {Array.from({ length: rows }, (_, row) => (
            <tr key={row}>
              {Array.from({ length: columns }, (_, column) => {
                const index = row * columns + column;
                return (
                  <td key={column}>
                    <input
                      aria-label={`Table cell ${row + 1}, ${column + 1}`}
                      value={cells[index] ?? ""}
                      readOnly={readOnly}
                      onChange={(event) => {
                        const next = [...cells];
                        next[index] = event.currentTarget.value;
                        onChange({ ...element.data, cells: next, rows, columns });
                      }}
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    );
  }
  if (element.kind === "code") {
    return <div className="notebook-code-block"><span>{String(element.data.language ?? "code")}</span>{textArea("Code")}</div>;
  }
  if (element.kind === "equation") {
    let markup = "";
    let invalid = false;
    try {
      markup = katex.renderToString(text || "\\text{Enter an equation}", { throwOnError: true, displayMode: true });
    } catch {
      invalid = true;
    }
    return (
      <div className={`notebook-equation${invalid ? " has-error" : ""}`}>
        {textArea("LaTeX equation")}
        {invalid
          ? <span className="notebook-equation-error">This equation could not be rendered.</span>
          : <div className="notebook-equation-preview" dangerouslySetInnerHTML={{ __html: markup }} />}
      </div>
    );
  }
  if (element.kind === "list" || element.kind === "ordered-list") {
    const items = text.split("\n");
    const ListTag = element.kind === "list" ? "ul" : "ol";
    return (
      <ListTag className="notebook-element-list">
        {items.map((item, index) => (
          <li key={index}>
            <input aria-label={`List item ${index + 1}`} value={item} readOnly={readOnly} onChange={(event) => {
              const next = [...items];
              next[index] = event.currentTarget.value;
              onChange({ ...element.data, text: next.join("\n") });
            }} />
          </li>
        ))}
      </ListTag>
    );
  }
  if (element.kind === "checklist") {
    const items = text.split("\n").map((line) => ({
      checked: /^\s*\[x\]\s*/i.test(line),
      label: line.replace(/^\s*\[[ x]\]\s*/i, ""),
    }));
    return (
      <ul className="notebook-checklist">
        {items.map((item, index) => (
          <li key={index}>
            <button
              type="button"
              aria-label={`${item.checked ? "Uncheck" : "Check"} ${item.label || `task ${index + 1}`}`}
              aria-pressed={item.checked}
              disabled={readOnly}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onChecklistChange(index, !item.checked)}
            >{item.checked ? <Check size={14} /> : null}</button>
            <input aria-label={`Checklist item ${index + 1}`} value={item.label} readOnly={readOnly} onChange={(event) => {
              const next = [...items];
              next[index] = { ...next[index], label: event.currentTarget.value };
              onChange({ ...element.data, text: next.map((entry) => `[${entry.checked ? "x" : " "}] ${entry.label}`).join("\n") });
            }} />
          </li>
        ))}
      </ul>
    );
  }
  return null;
}

function NotebookPageSurface({
  page,
  pageNumber,
  notebookId,
  shareToken,
  readOnly,
  selectedIds,
  tool,
  drawingPreview,
  onAddElement,
  onDrawingStart,
  onStartGesture,
  onSelect,
  onChangeElement,
  onChecklistChange,
  onDeleteSelected,
  onResizeStart,
  overlayRef,
  lassoRect,
  previewElementIds,
}: {
  page: NotebookPageDocument;
  pageNumber: number;
  notebookId: number;
  shareToken?: string;
  readOnly: boolean;
  selectedIds: string[];
  tool: NotebookTool;
  drawingPreview: DrawingPreview | null;
  onAddElement: (point: Point, pageId: string) => void;
  onDrawingStart: (event: React.PointerEvent, pageId: string) => void;
  onStartGesture: (event: React.PointerEvent, element: NotebookElement, pageId: string) => void;
  onSelect: (ids: string[]) => void;
  onChangeElement: (id: string, data: NotebookElementData) => void;
  onChecklistChange: (id: string, index: number, checked: boolean) => void;
  onDeleteSelected: () => void;
  onResizeStart: (event: React.PointerEvent, element: NotebookElement, pageId: string) => void;
  overlayRef: (element: HTMLDivElement | null) => void;
  lassoRect: { left: number; top: number; width: number; height: number } | null;
  previewElementIds: Set<string>;
}) {
  const templateName = getTemplateName(page.templateId);
  const active = page.elements;

  return (
    <article
      className={`notebook-paper notebook-paper--${page.templateId}`}
      aria-label={`Page ${pageNumber}, ${templateName} template`}
    >
      <header className="notebook-paper-header">
        <span>PAGE {String(pageNumber).padStart(2, "0")}</span>
        <span>FOLIO</span>
      </header>
      {isPlannerTemplate(page.templateId) ? (
        <div className="notebook-paper-planner" aria-hidden="true">
          <span className="notebook-paper-template-name">{templateName}</span>
          <div className="notebook-paper-planner-grid"><span>PRIORITIES</span><span>NOTES</span><span>IDEAS</span><i /><i /><i /></div>
          <div className="notebook-paper-planner-lines"><i /><i /><i /><i /><i /></div>
        </div>
      ) : (
        <div className="notebook-paper-blank" aria-hidden="true">
          {page.templateId !== "blank" && <span className="notebook-paper-template-name">{templateName}</span>}
        </div>
      )}
      <span className="notebook-paper-page-number" aria-hidden="true">{pageNumber}</span>
      <div
        className={`notebook-elements-layer tool-${tool}`}
        ref={overlayRef}
        onPointerDownCapture={(event) => {
          if (readOnly) return;
          if (tool === "pen" || tool === "pencil" || tool === "highlighter" || tool === "eraser") {
            onDrawingStart(event, page.id);
          }
        }}
        onPointerDown={(event) => {
          if (readOnly) return;
          if (event.target !== event.currentTarget) {
            return;
          }
          const rect = event.currentTarget.getBoundingClientRect();
          const point = {
            x: ((event.clientX - rect.left) / rect.width) * PAGE_WIDTH,
            y: ((event.clientY - rect.top) / rect.height) * PAGE_HEIGHT,
          };
          if (tool === "text" || tool === "sticky" || tool === "shape") {
            onAddElement(point, page.id);
          } else if (tool === "select") {
            onSelect([]);
          }
        }}
      >
        {active.map((element) => {
          const selected = selectedIds.includes(element.id);
          return (
            <div
              className={`notebook-element notebook-element--${element.kind}${selected ? " is-selected" : ""}${previewElementIds.has(element.id) ? " is-ai-preview" : ""}`}
              key={element.id}
              style={{
                left: `${element.x / PAGE_WIDTH * 100}%`,
                top: `${element.y / PAGE_HEIGHT * 100}%`,
                width: `${element.width / PAGE_WIDTH * 100}%`,
                height: `${element.height / PAGE_HEIGHT * 100}%`,
              }}
              onPointerDown={(event) => {
                if (readOnly) return;
                if (previewElementIds.has(element.id)) {
                  event.stopPropagation();
                  return;
                }
                if (tool === "select" && !(event.target instanceof Element && event.target.closest("a, button"))) {
                  onStartGesture(event, element, page.id);
                } else if (tool === "lasso" || tool === "hand") {
                  return;
                } else {
                  event.stopPropagation();
                  onSelect([element.id]);
                }
              }}
            >
              <ElementContents
                element={element}
                notebookId={notebookId}
                shareToken={shareToken}
                readOnly={readOnly}
                onChange={(data) => {
                  if (!previewElementIds.has(element.id)) onChangeElement(element.id, data);
                }}
                onChecklistChange={(index, checked) => {
                  if (!previewElementIds.has(element.id)) onChecklistChange(element.id, index, checked);
                }}
              />
              {!readOnly && selected && tool === "select" && (
                <>
                  <button className="notebook-element-delete" type="button" aria-label="Delete selected element" onPointerDown={(event) => event.stopPropagation()} onClick={onDeleteSelected}><Trash2 size={13} /></button>
                  <button className="notebook-element-resize" type="button" aria-label="Resize selected element" onPointerDown={(event) => onResizeStart(event, element, page.id)} />
                </>
              )}
            </div>
          );
        })}
        {drawingPreview?.pageId === page.id && (
          <StrokeGraphic
            paths={[drawingPreview.points]}
            tool={drawingPreview.tool}
            color={drawingPreview.color}
            size={drawingPreview.size}
            opacity={drawingPreview.opacity}
            width={PAGE_WIDTH}
            height={PAGE_HEIGHT}
          />
        )}
        {lassoRect && <div className="notebook-lasso-box" style={{ left: `${lassoRect.left / PAGE_WIDTH * 100}%`, top: `${lassoRect.top / PAGE_HEIGHT * 100}%`, width: `${lassoRect.width / PAGE_WIDTH * 100}%`, height: `${lassoRect.height / PAGE_HEIGHT * 100}%` }} />}
      </div>
    </article>
  );
}

function PageThumbnail({ page }: { page: NotebookPageDocument }) {
  return (
    <span className={`notebook-page-thumbnail notebook-page-thumbnail--${page.templateId}`}>
      <i /><i /><i />
      {page.elements.filter((element) => element.kind === "stroke").map((element) => {
        const tool = element.data.tool === "pencil" || element.data.tool === "highlighter"
          ? element.data.tool
          : "pen";
        const paths = strokePaths(element.data);
        return (
          <svg
            key={element.id}
            className="notebook-page-thumbnail-stroke"
            style={{
              left: `${element.x / PAGE_WIDTH * 100}%`,
              top: `${element.y / PAGE_HEIGHT * 100}%`,
              width: `${element.width / PAGE_WIDTH * 100}%`,
              height: `${element.height / PAGE_HEIGHT * 100}%`,
            }}
            viewBox={`0 0 ${Math.max(1, element.width)} ${Math.max(1, element.height)}`}
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <g opacity={tool === "highlighter" && typeof element.data.opacity === "number" ? element.data.opacity : 1}>
              {paths.map((path, index) => (
                <polyline
                  key={index}
                  points={path.map((point) => `${point.x},${point.y}`).join(" ")}
                  fill="none"
                  stroke={typeof element.data.color === "string" ? element.data.color : "#28372d"}
                  strokeWidth={Math.max(8, Number(element.data.size ?? 3) * 2)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}
            </g>
          </svg>
        );
      })}
    </span>
  );
}

export function NotebookEditor({ notebook }: NotebookEditorProps) {
  const readOnly = notebook.readOnly ?? false;
  const { resolvedTheme, setTheme } = useTheme();
  const [pages, setPages] = useState(notebook.pages);
  const [activePageId, setActivePageId] = useState(notebook.pages[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tool, setTool] = useState<NotebookTool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rectangle");
  const [stickyColor, setStickyColor] = useState(STICKY_COLORS[0]);
  const [toolSettings, setToolSettings] = useState<ToolSettings>(INITIAL_TOOL_SETTINGS);
  const [eraserMode, setEraserMode] = useState<EraserMode>("stroke");
  const [drawingPreview, setDrawingPreview] = useState<DrawingPreview | null>(null);
  const [zoom, setZoom] = useState(100);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [agentOpen, setAgentOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [agentMessages, setAgentMessages] = useState<AgentMessage[]>([]);
  const [agentActions, setAgentActions] = useState<AgentPreviewAction[]>([]);
  const [lassoRect, setLassoRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const pagesRef = useRef(pages);
  const selectedIdsRef = useRef(selectedIds);
  const undoStack = useRef<NotebookPageDocument[][]>([]);
  const redoStack = useRef<NotebookPageDocument[][]>([]);
  const agentActionsRef = useRef(agentActions);
  const agentPanelRef = useRef<PanelImperativeHandle | null>(null);
  const copiedElements = useRef<NotebookElement[]>([]);
  const pasteOffset = useRef(0);
  const dirtyRef = useRef(false);
  const savingRef = useRef(false);
  const saveRequestedRef = useRef(false);
  const saveFailedRef = useRef(false);
  const saveDocumentRef = useRef<() => Promise<void>>(async () => {});
  const gestureRef = useRef<Gesture | null>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<string, HTMLDivElement>());
  const overlayRefs = useRef(new Map<string, HTMLDivElement>());
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const activeTool = spaceHeld ? "hand" : tool;
  const projectedPages = useMemo(
    () => applyAgentPreviewActions(pages, agentActions),
    [agentActions, pages],
  );
  const activePage = projectedPages.find((page) => page.id === activePageId) ?? projectedPages[0];
  const previewElementIds = new Set(agentActions.flatMap((action) =>
    action.type === "add_element"
      ? [action.element.id]
      : action.type === "update_element"
        ? [action.elementId]
        : action.page.elements.map((element) => element.id),
  ));

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    agentActionsRef.current = agentActions;
  }, [agentActions]);
  useLayoutEffect(() => {
    agentPanelRef.current?.collapse();
  }, []);
  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    saveFailedRef.current = false;
    setSaveStatus("saving");
  }, []);

  const pushUndoSnapshot = useCallback(() => {
    undoStack.current.push(clonePages(pagesRef.current));
    if (undoStack.current.length > 100) undoStack.current.shift();
    setCanUndo(true);
    redoStack.current = [];
    setCanRedo(false);
  }, []);

  const commitPages = useCallback((update: (current: NotebookPageDocument[]) => NotebookPageDocument[]) => {
    if (readOnly) return;
    const current = pagesRef.current;
    const next = update(current);
    if (next === current) return;
    pushUndoSnapshot();
    pagesRef.current = next;
    setPages(next);
    markDirty();
  }, [markDirty, pushUndoSnapshot, readOnly]);

  const changeElementData = useCallback((id: string, data: NotebookElementData) => {
    const page = pagesRef.current.find((item) => item.elements.some((element) => element.id === id));
    if (!page) return;
    commitPages((current) => updatePageElements(current, page.id, (elements) =>
      elements.map((element) => element.id === id ? { ...element, data } : element),
    ));
  }, [commitPages]);

  const changeChecklist = useCallback((id: string, index: number, checked: boolean) => {
    const element = pagesRef.current.flatMap((page) => page.elements).find((item) => item.id === id);
    if (!element || typeof element.data.text !== "string") return;
    const rows = element.data.text.split("\n");
    const label = rows[index]?.replace(/^\s*\[[ x]\]\s*/i, "") ?? "";
    rows[index] = `[${checked ? "x" : " "}] ${label}`;
    changeElementData(id, { ...element.data, text: rows.join("\n") });
  }, [changeElementData]);

  useEffect(() => {
    saveDocumentRef.current = async () => {
      if (readOnly || !dirtyRef.current) return;
      if (savingRef.current) {
        saveRequestedRef.current = true;
        return;
      }
      savingRef.current = true;
      saveRequestedRef.current = false;
      const snapshot = JSON.stringify(pagesRef.current);
      try {
        const response = await fetch(`/api/notebooks/${notebook.id}/pages`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            ...(notebook.shareToken ? { "x-notebook-share": notebook.shareToken } : {}),
          },
          body: JSON.stringify({ pages: pagesRef.current }),
        });
        if (!response.ok) {
          const result = await response.json().catch(() => null) as { message?: string } | null;
          throw new Error(result?.message ?? "We couldn't save your changes.");
        }
        if (JSON.stringify(pagesRef.current) === snapshot) {
          dirtyRef.current = false;
          setSaveStatus("saved");
        }
      } catch (error) {
        console.error("Notebook autosave failed.", error);
        saveFailedRef.current = true;
        setSaveStatus("error");
        setNotice(error instanceof Error ? error.message : "We couldn't save your changes.");
      } finally {
        savingRef.current = false;
        if (dirtyRef.current && !saveFailedRef.current) {
          window.setTimeout(() => void saveDocumentRef.current(), saveRequestedRef.current ? 100 : 350);
        }
      }
    };
  }, [notebook.id, notebook.shareToken, readOnly]);

  useEffect(() => {
    if (readOnly) return;
    if (!dirtyRef.current) return;
    const timeout = window.setTimeout(() => void saveDocumentRef.current(), 700);
    return () => window.clearTimeout(timeout);
  }, [pages, readOnly]);

  useEffect(() => {
    const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
    pageRefs.current.get(activePageId)?.scrollIntoView({ behavior, block: "center" });
  }, [activePageId]);

  const undo = useCallback(() => {
    const previous = undoStack.current.pop();
    if (!previous) return;
    redoStack.current.push(clonePages(pagesRef.current));
    setCanRedo(true);
    pagesRef.current = previous;
    setPages(previous);
    setSelectedIds([]);
    setActivePageId((current) => previous.some((page) => page.id === current) ? current : previous[0]?.id ?? "");
    setCanUndo(undoStack.current.length > 0);
    markDirty();
  }, [markDirty]);

  const redo = useCallback(() => {
    const next = redoStack.current.pop();
    if (!next) return;
    undoStack.current.push(clonePages(pagesRef.current));
    setCanUndo(true);
    pagesRef.current = next;
    setPages(next);
    setSelectedIds([]);
    setActivePageId((current) => next.some((page) => page.id === current) ? current : next[0]?.id ?? "");
    setCanRedo(redoStack.current.length > 0);
    markDirty();
  }, [markDirty]);

  const deleteSelected = useCallback(() => {
    if (!selectedIdsRef.current.length) return;
    const selected = new Set(selectedIdsRef.current);
    commitPages((current) => current.map((page) => ({
      ...page,
      elements: page.elements.filter((element) => !selected.has(element.id)),
    })));
    setSelectedIds([]);
  }, [commitPages]);

  const copySelected = useCallback(() => {
    const selected = new Set(selectedIdsRef.current);
    copiedElements.current = pagesRef.current.flatMap((page) => page.elements)
      .filter((element) => selected.has(element.id))
      .map((item) => JSON.parse(JSON.stringify(item)) as NotebookElement);
    pasteOffset.current = 0;
  }, []);

  const pasteCopied = useCallback(() => {
    if (!activePage || !copiedElements.current.length) return;
    pasteOffset.current += 1;
    const offset = pasteOffset.current * 24;
    const pasted = copiedElements.current.map((element) => ({
      ...element,
      id: crypto.randomUUID(),
      x: Math.min(PAGE_WIDTH - element.width, element.x + offset),
      y: Math.min(PAGE_HEIGHT - element.height, element.y + offset),
      data: { ...element.data },
    }));
    commitPages((current) => updatePageElements(current, activePage.id, (elements) => [...elements, ...pasted]));
    setSelectedIds(pasted.map((element) => element.id));
  }, [activePage, commitPages]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (readOnly) return;
      if (event.code === "Space" && !isEditableTarget(event.target)) {
        event.preventDefault();
        setSpaceHeld(true);
        return;
      }
      if (isEditableTarget(event.target)) return;
      const modifier = event.metaKey || event.ctrlKey;
      if (modifier && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (modifier && event.key.toLowerCase() === "c" && selectedIdsRef.current.length) {
        event.preventDefault();
        copySelected();
        return;
      }
      if (modifier && event.key.toLowerCase() === "v" && copiedElements.current.length) {
        event.preventDefault();
        pasteCopied();
        return;
      }
      if (event.key === "Delete" || event.key === "Backspace") {
        if (selectedIdsRef.current.length) {
          event.preventDefault();
          deleteSelected();
        }
        return;
      }
      if (modifier || event.altKey) return;
      switch (event.key.toLowerCase()) {
        case "escape":
          gestureRef.current = null;
          setDrawingPreview(null);
          setLassoRect(null);
          setTool("select");
          setSpaceHeld(false);
          break;
        case "v": setTool("select"); break;
        case "p": setTool("pen"); break;
        case "b": setTool("pencil"); break;
        case "h": setTool("highlighter"); break;
        case "e": setTool("eraser"); break;
        case "l": setTool("lasso"); break;
        case "t": setTool("text"); break;
        case "n": setTool("sticky"); break;
        case "s": setTool("shape"); break;
      }
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code === "Space") setSpaceHeld(false);
    };
    const onBlur = () => setSpaceHeld(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [copySelected, deleteSelected, pasteCopied, readOnly, redo, undo]);

  const getPoint = useCallback((event: PointerEvent | React.PointerEvent, pageId: string): Point => {
    const overlay = overlayRefs.current.get(pageId);
    if (!overlay) return { x: 0, y: 0 };
    const rect = overlay.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * PAGE_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * PAGE_HEIGHT,
    };
  }, []);

  const eraseAt = useCallback((gesture: Gesture, point: Point) => {
    if (!gesture.pageId || !gesture.eraserPoints || !gesture.eraserMode) return;
    const previous = gesture.eraserPoints[gesture.eraserPoints.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) > 0.6) {
      gesture.eraserPoints.push(point);
    }
    const page = pagesRef.current.find((item) => item.id === gesture.pageId);
    if (!page) return;
    const nextElements = eraseStrokes(
      page.elements,
      gesture.eraserPoints,
      gesture.eraserMode,
      (gesture.eraserSize ?? 12) / 2,
    );
    if (nextElements === page.elements) return;
    const nextPages = updatePageElements(pagesRef.current, gesture.pageId, () => nextElements);
    if (!gesture.historyCaptured) {
      pushUndoSnapshot();
      gesture.historyCaptured = true;
    }
    pagesRef.current = nextPages;
    setPages(nextPages);
    markDirty();
  }, [markDirty, pushUndoSnapshot]);

  const startDrawing = useCallback((event: React.PointerEvent, pageId: string) => {
    if (
      event.button !== 0 ||
      (activeTool !== "pen" && activeTool !== "pencil" && activeTool !== "highlighter" && activeTool !== "eraser")
    ) return;
    event.preventDefault();
    event.stopPropagation();
    const point = getPoint(event, pageId);
    setActivePageId(pageId);
    setSelectedIds([]);
    if (activeTool === "eraser") {
      const settings = toolSettings.eraser;
      const gesture: Gesture = {
        mode: "erase",
        pageId,
        start: point,
        eraserMode,
        eraserSize: settings.size,
        eraserPoints: [point],
      };
      gestureRef.current = gesture;
      eraseAt(gesture, point);
      return;
    }

    const settings = toolSettings[activeTool];
    const strokePoint = { ...point, p: event.pressure > 0 ? event.pressure : 0.5 };
    gestureRef.current = {
      mode: "draw",
      pageId,
      start: point,
      tool: activeTool,
      points: [strokePoint],
      strokeSettings: { ...settings },
    };
    setDrawingPreview({
      pageId,
      tool: activeTool,
      ...settings,
      points: [strokePoint],
    });
  }, [activeTool, eraseAt, eraserMode, getPoint, toolSettings]);

  const addElementAt = useCallback((point: Point, kind?: NotebookElementKind, data?: NotebookElementData, pageId = activePage?.id) => {
    if (!pageId) return;
    const elementKind = kind ?? (tool === "text" ? "text" : tool === "sticky" ? "sticky" : shapeKind);
    const element = initialElement(elementKind, point.x, point.y, elementKind === "sticky"
      ? { color: stickyColor, ...data }
      : data);
    commitPages((current) => updatePageElements(current, pageId, (elements) => [...elements, element]));
    setActivePageId(pageId);
    setSelectedIds([element.id]);
    setTool("select");
  }, [activePage, commitPages, shapeKind, stickyColor, tool]);

  const stageAgentAction = useCallback((action: AgentAction) => {
    const currentActions = agentActionsRef.current;
    if (currentActions.length >= 30) {
      setNotice("Keep or discard the current AI preview before staging more changes.");
      return;
    }
    const projected = applyAgentPreviewActions(pagesRef.current, currentActions);

    if (action.type === "add_element") {
      const parsed = addElementToolSchema.safeParse(action.input);
      if (!parsed.success) {
        setNotice("The AI returned an invalid element preview.");
        return;
      }
      const pageId = parsed.data.pageId ?? activePageId;
      const page = projected.find((item) => item.id === pageId);
      if (!page) {
        setNotice("The AI tried to add an element to a page that no longer exists.");
        return;
      }
      const { kind, text, title, language, cells, rows, columns, color } = parsed.data;
      const data: NotebookElementData = {};
      if (text !== undefined) data.text = text;
      if (title !== undefined) data.title = title;
      if (language !== undefined) data.language = language;
      if (cells !== undefined) data.cells = cells;
      if (rows !== undefined) data.rows = rows;
      if (columns !== undefined) data.columns = columns;
      if (color !== undefined) data.color = color;
      const element = createNotebookElement(kind, data, page.elements, action.elementId);
      if (!element) {
        setNotice("There is no free space on that page. Ask the agent to create a new page first.");
        return;
      }
      const next = [...currentActions, { type: "add_element", pageId, element } satisfies AgentPreviewAction];
      setSelectedIds([]);
      agentActionsRef.current = next;
      setAgentActions(next);
      return;
    }

    if (action.type === "update_element") {
      const parsed = updateElementToolSchema.safeParse(action.input);
      if (!parsed.success) {
        setNotice("The AI returned an invalid element update.");
        return;
      }
      const element = projected.flatMap((page) => page.elements)
        .find((item) => item.id === parsed.data.elementId);
      if (!element) {
        setNotice("The AI tried to update an element that no longer exists.");
        return;
      }
      const { elementId, ...changes } = parsed.data;
      const nextData: NotebookElementData = {};
      if (changes.text !== undefined) nextData.text = changes.text;
      if (changes.title !== undefined) nextData.title = changes.title;
      if (changes.language !== undefined) nextData.language = changes.language;
      if (changes.cells !== undefined) nextData.cells = changes.cells;
      if (changes.rows !== undefined) nextData.rows = changes.rows;
      if (changes.columns !== undefined) nextData.columns = changes.columns;
      if (changes.color !== undefined) nextData.color = changes.color;
      const next = [...currentActions, {
        type: "update_element",
        elementId,
        data: nextData,
      } satisfies AgentPreviewAction];
      setSelectedIds([]);
      agentActionsRef.current = next;
      setAgentActions(next);
      return;
    }

    const parsed = createPageToolSchema.safeParse(action.input);
    if (!parsed.success || (parsed.data.templateId && !isNotebookTemplateId(parsed.data.templateId))) {
      setNotice("The AI returned an invalid page preview.");
      return;
    }
    if (projected.length >= 100) {
      setNotice("This notebook already has the maximum of 100 pages.");
      return;
    }
    const page: NotebookPageDocument = {
      id: action.pageId,
      templateId: parsed.data.templateId && isNotebookTemplateId(parsed.data.templateId)
        ? parsed.data.templateId
        : notebook.templateId,
      elements: [],
    };
    if (parsed.data.title) {
      const heading = createNotebookElement("text", { text: parsed.data.title }, page.elements);
      if (heading) page.elements.push(heading);
    }
    const next = [...currentActions, { type: "create_page", page } satisfies AgentPreviewAction];
    setSelectedIds([]);
    agentActionsRef.current = next;
    setAgentActions(next);
  }, [activePageId, notebook.templateId]);

  const stageAgentMarkdown = useCallback((
    markdown: string,
    kind?: "text" | "sticky",
  ) => {
    const currentActions = agentActionsRef.current;
    const nextActions = [...currentActions];
    let projected = applyAgentPreviewActions(pagesRef.current, currentActions);
    let targetPageId = activePageId;
    const blocks = kind
      ? [{ kind, data: { text: markdown } } as const]
      : markdownToElementInputs(markdown);
    if (!blocks.length) {
      setNotice("There was no notebook content to add.");
      return;
    }
    if (nextActions.length + blocks.length > 30) {
      setNotice("This reply contains too many separate blocks. Add a shorter selection or reply.");
      return;
    }

    for (const block of blocks) {
      let page = projected.find((item) => item.id === targetPageId);
      if (!page) {
        page = projected[0];
        targetPageId = page?.id ?? "";
      }
      let element = page
        ? createNotebookElement(block.kind, block.data, page.elements)
        : null;
      if (!element) {
        if (projected.length >= 100) {
          setNotice("There is not enough free space to preview this reply.");
          break;
        }
        const nextPage: NotebookPageDocument = {
          id: crypto.randomUUID(),
          templateId: notebook.templateId,
          elements: [],
        };
        nextActions.push({ type: "create_page", page: nextPage });
        projected = applyAgentPreviewActions(projected, [{ type: "create_page", page: nextPage }]);
        targetPageId = nextPage.id;
        page = nextPage;
        element = createNotebookElement(block.kind, block.data, page.elements);
      }
      if (!page || !element) {
        setNotice("The AI reply could not be placed on the notebook page.");
        break;
      }
      const addAction: AgentPreviewAction = { type: "add_element", pageId: page.id, element };
      nextActions.push(addAction);
      projected = applyAgentPreviewActions(projected, [addAction]);
    }
    setSelectedIds([]);
    agentActionsRef.current = nextActions;
    setAgentActions(nextActions);
    setNotice("");
  }, [activePageId, notebook.templateId]);

  const keepAgentPreview = useCallback(() => {
    const actions = agentActionsRef.current;
    if (!actions.length) return;
    const updated = applyAgentPreviewActions(pagesRef.current, actions);
    commitPages(() => updated);
    const lastAdded = [...actions].reverse().find((action) =>
      action.type === "add_element" || action.type === "create_page",
    );
    if (lastAdded) {
      setActivePageId(lastAdded.type === "add_element" ? lastAdded.pageId : lastAdded.page.id);
    }
    agentActionsRef.current = [];
    setAgentActions([]);
    setSelectedIds([]);
    setNotice("AI changes added to the notebook.");
  }, [commitPages]);

  const discardAgentPreview = useCallback(() => {
    agentActionsRef.current = [];
    setAgentActions([]);
    setNotice("AI preview discarded.");
  }, []);

  const toggleAgentPanel = useCallback(() => {
    if (agentOpen) {
      agentPanelRef.current?.collapse();
      setAgentOpen(false);
    } else {
      agentPanelRef.current?.expand();
      setAgentOpen(true);
    }
  }, [agentOpen]);

  const startGesture = useCallback((event: React.PointerEvent, element: NotebookElement, pageId: string, mode: "move" | "resize" = "move") => {
    if (tool !== "select") return;
    event.preventDefault();
    event.stopPropagation();
    setActivePageId(pageId);
    setSelectedIds([element.id]);
    undoStack.current.push(clonePages(pagesRef.current));
    if (undoStack.current.length > 100) undoStack.current.shift();
    setCanUndo(true);
    redoStack.current = [];
    setCanRedo(false);
    gestureRef.current = {
      mode,
      pageId,
      start: getPoint(event, pageId),
      elementId: element.id,
      original: { x: element.x, y: element.y, width: element.width, height: element.height },
    };
  }, [getPoint, tool]);

  const startResize = useCallback((event: React.PointerEvent, element: NotebookElement, pageId: string) => {
    startGesture(event, element, pageId, "resize");
  }, [startGesture]);

  const startLasso = useCallback((event: React.PointerEvent, pageId: string) => {
    if (activeTool !== "lasso") return;
    const start = getPoint(event, pageId);
    gestureRef.current = { mode: "lasso", pageId, start };
    setActivePageId(pageId);
    setSelectedIds([]);
    setLassoRect({ left: start.x, top: start.y, width: 0, height: 0 });
  }, [activeTool, getPoint]);

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture) return;
      if (gesture.mode === "pan") {
        const canvas = canvasRef.current;
        if (canvas) {
          canvas.scrollLeft = (gesture.scrollLeft ?? 0) + gesture.start.x - event.clientX;
          canvas.scrollTop = (gesture.scrollTop ?? 0) + gesture.start.y - event.clientY;
        }
        return;
      }
      if (!gesture.pageId) return;
      const point = getPoint(event, gesture.pageId);
      if (gesture.mode === "draw" && gesture.points && gesture.tool && gesture.strokeSettings) {
        const previous = gesture.points[gesture.points.length - 1];
        if (Math.hypot(point.x - previous.x, point.y - previous.y) > 0.7) {
          if (gesture.points.length >= 500) {
            gesture.points = gesture.points.filter((_, index) => index % 2 === 0);
          }
          gesture.points.push({ ...point, p: event.pressure > 0 ? event.pressure : 0.5 });
          setDrawingPreview({
            pageId: gesture.pageId,
            tool: gesture.tool,
            ...gesture.strokeSettings,
            points: [...gesture.points],
          });
        }
        return;
      }
      if (gesture.mode === "erase") {
        eraseAt(gesture, point);
        return;
      }
      if (gesture.mode === "lasso") {
        setLassoRect({
          left: Math.min(gesture.start.x, point.x),
          top: Math.min(gesture.start.y, point.y),
          width: Math.abs(gesture.start.x - point.x),
          height: Math.abs(gesture.start.y - point.y),
        });
        return;
      }
      if (!gesture.elementId || !gesture.original) return;
      const deltaX = point.x - gesture.start.x;
      const deltaY = point.y - gesture.start.y;
      const original = gesture.original;
      pagesRef.current = updatePageElements(pagesRef.current, gesture.pageId, (elements) =>
        elements.map((element) => {
          if (element.id !== gesture.elementId) return element;
          if (gesture.mode === "resize") {
            return { ...element, width: Math.max(50, Math.min(PAGE_WIDTH - element.x, original.width + deltaX)), height: Math.max(35, Math.min(PAGE_HEIGHT - element.y, original.height + deltaY)) };
          }
          return { ...element, x: Math.max(0, Math.min(PAGE_WIDTH - element.width, original.x + deltaX)), y: Math.max(35, Math.min(PAGE_HEIGHT - element.height, original.y + deltaY)) };
        }),
      );
      setPages(pagesRef.current);
      markDirty();
    };
    const onUp = (event: PointerEvent) => {
      const gesture = gestureRef.current;
      if (!gesture) return;
      if (gesture.mode === "lasso" && gesture.pageId) {
        const page = pagesRef.current.find((item) => item.id === gesture.pageId);
        const end = getPoint(event, gesture.pageId);
        const left = Math.min(gesture.start.x, end.x);
        const top = Math.min(gesture.start.y, end.y);
        const right = Math.max(gesture.start.x, end.x);
        const bottom = Math.max(gesture.start.y, end.y);
        setActivePageId(gesture.pageId);
        setSelectedIds(page?.elements.filter((element) => (
          element.x < right &&
          element.x + element.width > left &&
          element.y < bottom &&
          element.y + element.height > top
        )).map((element) => element.id) ?? []);
      }
      if (gesture.mode === "draw" && gesture.pageId && gesture.tool && gesture.points && gesture.strokeSettings) {
        const pageId = gesture.pageId;
        const point = getPoint(event, pageId);
        const previous = gesture.points[gesture.points.length - 1];
        if (Math.hypot(point.x - previous.x, point.y - previous.y) > 0.2) {
          if (gesture.points.length >= 500) {
            gesture.points = gesture.points.filter((_, index) => index % 2 === 0);
          }
          gesture.points.push({ ...point, p: event.pressure > 0 ? event.pressure : 0.5 });
        }
        const element = makeStrokeElement(gesture.points, gesture.tool, gesture.strokeSettings);
        commitPages((current) => updatePageElements(current, pageId, (elements) => [...elements, element]));
        setActivePageId(pageId);
      }
      if (gesture.mode === "erase" && gesture.pageId) {
        eraseAt(gesture, getPoint(event, gesture.pageId));
      }
      gestureRef.current = null;
      setDrawingPreview(null);
      setLassoRect(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [commitPages, eraseAt, getPoint, markDirty]);

  const onCanvasPointerDown = (event: React.PointerEvent, pageId: string) => {
    if (readOnly) return;
    if (activeTool === "hand") {
      event.preventDefault();
      gestureRef.current = {
        mode: "pan",
        start: { x: event.clientX, y: event.clientY },
        scrollLeft: canvasRef.current?.scrollLeft ?? 0,
        scrollTop: canvasRef.current?.scrollTop ?? 0,
      };
    } else {
      startLasso(event, pageId);
    }
  };

  function addPage(afterId?: string) {
    const nextPages = pagesRef.current;
    const newPage: NotebookPageDocument = {
      id: crypto.randomUUID(),
      templateId: notebook.templateId,
      elements: [],
    };
    const insertAt = afterId ? nextPages.findIndex((page) => page.id === afterId) + 1 : nextPages.length;
    commitPages((current) => {
      const updated = [...current];
      updated.splice(insertAt, 0, newPage);
      return updated;
    });
    setActivePageId(newPage.id);
    setSelectedIds([]);
  }

  function duplicatePage(page: NotebookPageDocument) {
    const duplicate: NotebookPageDocument = {
      ...page,
      id: crypto.randomUUID(),
      elements: page.elements.map((element) => ({ ...element, id: crypto.randomUUID(), data: { ...element.data } })),
    };
    const index = pagesRef.current.findIndex((item) => item.id === page.id);
    commitPages((current) => {
      const updated = [...current];
      updated.splice(index + 1, 0, duplicate);
      return updated;
    });
    setActivePageId(duplicate.id);
    setSelectedIds([]);
  }

  function deletePage(pageId: string) {
    if (pagesRef.current.length <= 1) return;
    const index = pagesRef.current.findIndex((page) => page.id === pageId);
    const nextPages = pagesRef.current.filter((page) => page.id !== pageId);
    commitPages(() => nextPages);
    if (activePageId === pageId) {
      setActivePageId(nextPages[Math.min(index, nextPages.length - 1)].id);
      setSelectedIds([]);
    }
  }

  function changePageTemplate(pageId: string, templateId: NotebookTemplateId) {
    commitPages((current) => current.map((page) => page.id === pageId ? { ...page, templateId } : page));
  }

  async function uploadFile(file: File | undefined, kind: "image" | "file") {
    if (!file || !activePage) return;
    setNotice("");
    if (kind === "image" && !SUPPORTED_IMAGE_TYPES.includes(file.type)) {
      setNotice("Choose a PNG, JPEG, GIF, WebP, or AVIF image. Other formats can be uploaded as files.");
      return;
    }
    const form = new FormData();
    form.set("file", file);
    try {
      const response = await fetch(`/api/notebooks/${notebook.id}/assets`, {
        method: "POST",
        headers: notebook.shareToken ? { "x-notebook-share": notebook.shareToken } : undefined,
        body: form,
      });
      const result = await response.json() as { asset?: { id: string; name: string; contentType: string; size: number }; message?: string };
      if (!response.ok || !result.asset) {
        throw new Error(result.message ?? "We couldn't upload this file.");
      }
      const element = initialElement(kind, 150, 210, {
        assetId: result.asset.id,
        fileName: result.asset.name,
        contentType: result.asset.contentType,
        size: result.asset.size,
      });
      commitPages((current) => updatePageElements(current, activePage.id, (elements) => [...elements, element]));
      setSelectedIds([element.id]);
      setTool("select");
    } catch (error) {
      console.error("Notebook upload failed.", error);
      setNotice(error instanceof Error ? error.message : "We couldn't upload this file.");
    }
  }

  function addLink() {
    const value = window.prompt("Paste a web link");
    if (!value) return;
    const url = safeLink(value.trim());
    if (!url) {
      setNotice("Enter a valid HTTP or HTTPS link.");
      return;
    }
    addElementAt({ x: 150, y: 210 }, "link", { url: url.href, title: url.hostname });
  }

  function addFromMenu(kind: NotebookElementKind) {
    addElementAt({ x: 150, y: 230 }, kind);
    const menu = document.querySelector(".notebook-insert-menu");
    menu?.removeAttribute("open");
  }

  return (
    <main className={`notebook-editor${readOnly ? " is-read-only" : ""}`}>
      <header className="notebook-editor-header">
        <div className="notebook-editor-header-left">
          <Link className="notebook-editor-icon-button" href="/notebooks" aria-label="Back to notebooks" title="Back to notebooks"><ArrowLeft size={19} aria-hidden="true" /></Link>
          <button className={`notebook-editor-icon-button${sidebarOpen ? " is-active" : ""}`} type="button" aria-label={sidebarOpen ? "Hide page sidebar" : "Show page sidebar"} aria-pressed={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><PanelLeft size={19} aria-hidden="true" /></button>
          <span className="notebook-editor-divider" aria-hidden="true" />
          <div className="notebook-editor-name" title={notebook.name}><strong>{notebook.name}</strong><span>{notebook.shareToken ? "Shared notebook" : "Notebook"}</span></div>
          <span className={`notebook-save-status is-${saveStatus}`} role="status">{readOnly ? "Read only" : saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Not saved" : "Saved"}</span>
        </div>

        {!readOnly && <nav className="notebook-editor-tools" aria-label="Notebook tools">
          <div className="notebook-editor-tool-group">
            {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
              <button className={`notebook-editor-tool${tool === id ? " is-selected" : ""}`} key={id} type="button" aria-label={`${label} tool (${shortcut})`} aria-pressed={tool === id} title={`${label} · ${shortcut}`} onClick={() => setTool(id)}>
                <Icon size={17} aria-hidden="true" /><span>{label}</span><kbd>{shortcut}</kbd>
              </button>
            ))}
          </div>
          <span className="notebook-editor-tool-divider" aria-hidden="true" />
          <div className="notebook-editor-tool-group">
            <button className="notebook-editor-tool" type="button" onClick={() => imageInput.current?.click()}><ImagePlus size={17} /><span>Image</span></button>
            <button className="notebook-editor-tool" type="button" onClick={() => fileInput.current?.click()}><Upload size={17} /><span>File</span></button>
          </div>
          <input ref={imageInput} className="notebook-editor-hidden-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" aria-label="Upload an image" onChange={(event) => { void uploadFile(event.currentTarget.files?.[0], "image"); event.currentTarget.value = ""; }} />
          <input ref={fileInput} className="notebook-editor-hidden-input" type="file" aria-label="Upload a file" onChange={(event) => { void uploadFile(event.currentTarget.files?.[0], "file"); event.currentTarget.value = ""; }} />
        </nav>}

        <div className="notebook-editor-header-right">
          {!readOnly && selectedIds.length > 0 && (
            <div className="notebook-edit-history" aria-label="Selected element actions">
              <button className="notebook-editor-icon-button" type="button" title="Copy" aria-label="Copy selected elements" onClick={copySelected}><Copy size={17} /></button>
              <button className="notebook-editor-icon-button" type="button" title="Delete" aria-label="Delete selected elements" onClick={deleteSelected}><Trash2 size={17} /></button>
            </div>
          )}
          <div className="notebook-editor-zoom" aria-label={`Zoom ${zoom}%`}>
            <button className="notebook-editor-icon-button" type="button" aria-label="Zoom out" disabled={zoom <= 70} onClick={() => setZoom((current) => Math.max(70, current - 10))}><ZoomOut size={17} /></button>
            <span>{zoom}%</span>
            <button className="notebook-editor-icon-button" type="button" aria-label="Zoom in" disabled={zoom >= 130} onClick={() => setZoom((current) => Math.min(130, current + 10))}><ZoomIn size={17} /></button>
          </div>
          {!readOnly && <button className="notebook-editor-add-page" type="button" onClick={() => addPage()}><Plus size={17} /><span>New page</span></button>}
          {!notebook.shareToken && <button className="notebook-editor-share" type="button" onClick={() => setShareOpen(true)}><Share2 size={16} /><span>Share</span></button>}
          <button className="notebook-editor-export" type="button" onClick={() => setExportOpen(true)}><Download size={16} /><span>Export</span></button>
          {agentActions.length > 0 && (
            <div className="notebook-agent-header-actions" aria-label="AI preview actions">
              <button type="button" className="notebook-agent-discard" onClick={discardAgentPreview}>Discard</button>
              <button type="button" className="notebook-agent-keep" onClick={keepAgentPreview}>Keep changes</button>
            </div>
          )}
          {!readOnly && <button
            className={`notebook-editor-ai-agent${agentOpen ? " is-active" : ""}`}
            type="button"
            aria-pressed={agentOpen}
            onClick={toggleAgentPanel}
          >
            <HugeiconsIcon icon={AiSparklesIcon} size={17} aria-hidden="true" />
            <span>AI Agent</span>
          </button>}
          <details className="notebook-editor-options">
            <summary className="notebook-editor-icon-button" aria-label="More notebook options" title="More options"><MoreHorizontal size={19} /></summary>
            <div className="notebook-editor-options-menu">
              <button type="button" onClick={() => setZoom(100)}>Reset zoom</button>
              <button type="button" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}><Moon size={14} />Toggle dark mode</button>
              <Link href="/notebooks">Back to your notebooks</Link>
            </div>
          </details>
        </div>
      </header>

      <ResizablePanelGroup className="notebook-editor-panels" orientation="horizontal">
        <ResizablePanel
          className="notebook-editor-main-panel"
          defaultSize="67%"
          minSize="38%"
        >
          <div className={`notebook-editor-body${sidebarOpen ? "" : " sidebar-is-closed"}`}>
            {sidebarOpen && (
              <aside className="notebook-page-sidebar" aria-label="Notebook pages">
                <div className="notebook-page-sidebar-heading"><div><span>{notebook.shareToken ? "SHARED NOTEBOOK" : "YOUR NOTEBOOK"}</span><strong>Pages <small>{projectedPages.length}</small></strong></div>{!readOnly && <button className="notebook-editor-icon-button notebook-sidebar-add" type="button" aria-label="Add a new page" onClick={() => addPage()}><Plus size={17} /></button>}</div>
                <div className="notebook-page-list">
                  {projectedPages.map((page, index) => {
                    const previewPage = !pages.some((item) => item.id === page.id);
                    return (
                      <div className={`notebook-page-list-item${page.id === activePageId ? " is-current" : ""}${previewPage ? " is-ai-preview" : ""}`} key={page.id}>
                        <button className="notebook-page-thumbnail-button" type="button" aria-label={`Go to page ${index + 1}`} aria-current={page.id === activePageId ? "page" : undefined} onClick={() => { setActivePageId(page.id); setSelectedIds([]); }}>
                          <PageThumbnail page={page} />
                          <span className="notebook-page-thumbnail-caption"><strong>Page {index + 1}</strong><small>{previewPage ? "AI preview" : getTemplateName(page.templateId)}</small></span>
                        </button>
                        {!readOnly && !previewPage && (
                          <details className="notebook-page-menu">
                            <summary aria-label={`Options for page ${index + 1}`}><MoreHorizontal size={16} /></summary>
                            <div className="notebook-page-menu-content">
                              <button type="button" onClick={() => addPage(page.id)}><Plus size={14} />Add page after</button>
                              <button type="button" onClick={() => duplicatePage(page)}><Copy size={14} />Duplicate page</button>
                              <details className="notebook-template-menu">
                                <summary>Change template</summary>
                                <div>{NOTEBOOK_TEMPLATES.map((template) => <button key={template.id} className={page.templateId === template.id ? "is-selected" : ""} type="button" onClick={() => changePageTemplate(page.id, template.id)}>{template.name}</button>)}</div>
                              </details>
                              <button className="is-destructive" type="button" disabled={pages.length <= 1} onClick={() => deletePage(page.id)}><Trash2 size={14} />Delete page</button>
                            </div>
                          </details>
                        )}
                      </div>
                    );
                  })}
                </div>
                {!readOnly && <button className="notebook-sidebar-new-page" type="button" onClick={() => addPage()}><Plus size={15} />Add page</button>}
                <div className="notebook-page-sidebar-footer"><span className={`notebook-sidebar-status-dot is-${saveStatus}`} />{readOnly ? "Read-only access" : saveStatus === "saving" ? "Saving changes…" : saveStatus === "error" ? "Save failed" : "All changes saved"}</div>
              </aside>
            )}

            <section className="notebook-workspace" aria-label="Notebook workspace">
              <div className={`notebook-workspace-canvas${activeTool === "hand" ? " is-panning" : ""}`} ref={canvasRef}>
                <div className="notebook-page-stack" style={{ "--page-zoom": zoom / 100 } as React.CSSProperties}>
                  {projectedPages.map((page, index) => (
                    <div className={`notebook-page-frame${page.id === activePageId ? " is-current" : ""}`} key={page.id} ref={(element) => { if (element) pageRefs.current.set(page.id, element); else pageRefs.current.delete(page.id); }} onPointerDown={(event) => onCanvasPointerDown(event, page.id)} onClick={() => { if (page.id !== activePageId) { setActivePageId(page.id); setSelectedIds([]); } }}>
                      <NotebookPageSurface
                        page={page}
                        pageNumber={index + 1}
                        notebookId={notebook.id}
                        shareToken={notebook.shareToken}
                        readOnly={readOnly}
                        selectedIds={page.id === activePageId ? selectedIds : []}
                        tool={page.id === activePageId ? activeTool : "select"}
                        drawingPreview={drawingPreview}
                        onAddElement={(point, pageId) => addElementAt(point, undefined, undefined, pageId)}
                        onDrawingStart={startDrawing}
                        onStartGesture={startGesture}
                        onSelect={(ids) => { setActivePageId(page.id); setSelectedIds(ids); }}
                        onChangeElement={changeElementData}
                        onChecklistChange={changeChecklist}
                        onDeleteSelected={deleteSelected}
                        onResizeStart={startResize}
                        overlayRef={(element) => {
                          if (element) overlayRefs.current.set(page.id, element);
                          else overlayRefs.current.delete(page.id);
                        }}
                        lassoRect={page.id === activePageId ? lassoRect : null}
                        previewElementIds={previewElementIds}
                      />
                      <span className="notebook-workspace-page-count">{String(index + 1).padStart(2, "0")}</span>
                    </div>
                  ))}
                  {!readOnly && <button className="notebook-end-add-page" type="button" onClick={() => addPage()}><Plus size={16} />Add another page</button>}
                </div>
              </div>
            </section>
          </div>
        </ResizablePanel>
        <ResizableHandle
          withHandle
          className={`notebook-agent-resize-handle${agentOpen ? "" : " is-collapsed"}`}
        />
        <ResizablePanel
          className="notebook-agent-panel"
          defaultSize="33%"
          minSize="25%"
          maxSize="60%"
          collapsible
          collapsedSize="0%"
          panelRef={agentPanelRef}
          aria-hidden={!agentOpen}
          inert={!agentOpen}
        >
          <AgentSidebar
            notebookId={notebook.id}
            activePageId={activePageId}
            pages={projectedPages}
            messages={agentMessages}
            onMessagesChange={setAgentMessages}
            previewActions={agentActions}
            onStageAction={stageAgentAction}
            onStageMarkdown={stageAgentMarkdown}
          />
        </ResizablePanel>
      </ResizablePanelGroup>

      {!readOnly && <NotebookToolTray
        tool={tool}
        setTool={setTool}
        settings={toolSettings}
        setSettings={(id, value) => setToolSettings((current) => ({ ...current, [id]: value }))}
        eraserMode={eraserMode}
        setEraserMode={setEraserMode}
        stickyColor={stickyColor}
        setStickyColor={setStickyColor}
        shapeKind={shapeKind}
        setShapeKind={setShapeKind}
        canUndo={canUndo}
        canRedo={canRedo}
        undo={undo}
        redo={redo}
      />}

      {!readOnly && (
        <div className="notebook-insert-island">
          <details className="notebook-insert-menu">
            <summary aria-label="Insert content" title="Insert content"><Plus size={19} /><span>Insert</span></summary>
            <div className="notebook-insert-menu-content">
              <button type="button" onClick={() => addFromMenu("table")}><Table2 size={16} />Table</button>
              <button type="button" onClick={addLink}><Link2 size={16} />Link or video</button>
              <button type="button" onClick={() => addFromMenu("code")}><Code2 size={16} />Code block</button>
              <button type="button" onClick={() => addFromMenu("equation")}><Sigma size={16} />Equation</button>
              <button type="button" onClick={() => addFromMenu("list")}><List size={16} />List</button>
              <button type="button" onClick={() => addFromMenu("ordered-list")}><ListOrdered size={16} />Ordered list</button>
              <button type="button" onClick={() => addFromMenu("checklist")}><CheckSquare size={16} />Checklist</button>
            </div>
          </details>
        </div>
      )}

      {!notebook.shareToken && (
        <NotebookShareDialog
          open={shareOpen}
          onOpenChange={setShareOpen}
          notebookId={notebook.id}
          notebookName={notebook.name}
        />
      )}
      <NotebookExportDialog
        key={exportOpen ? "open" : "closed"}
        open={exportOpen}
        onOpenChange={setExportOpen}
        notebookName={notebook.name}
      />

      {notice && <div className="notebook-editor-notice" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
    </main>
  );
}
