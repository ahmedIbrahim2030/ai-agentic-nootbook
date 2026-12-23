"use client";

import katex from "katex";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckSquare,
  Circle,
  Code2,
  Copy,
  Download,
  File,
  Hand,
  ImagePlus,
  Link2,
  List,
  ListOrdered,
  Lasso,
  Minus,
  MoreHorizontal,
  Moon,
  MousePointer2,
  PanelLeft,
  Plus,
  Redo2,
  Share2,
  Shapes,
  Sigma,
  Square,
  StickyNote,
  Table2,
  Trash2,
  Type,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import {
  NOTEBOOK_TEMPLATES,
  type NotebookTemplateId,
} from "@/lib/notebook-options";
import type {
  NotebookElement,
  NotebookElementData,
  NotebookElementKind,
  NotebookPageDocument,
} from "@/lib/notebook-elements";

type NotebookEditorProps = {
  notebook: {
    id: number;
    name: string;
    templateId: NotebookTemplateId;
    pages: NotebookPageDocument[];
  };
};

type Tool = "select" | "hand" | "lasso" | "text" | "sticky" | "shape";
type ShapeKind = "rectangle" | "ellipse" | "line" | "arrow";
type SaveStatus = "saved" | "saving" | "error";
type Point = { x: number; y: number };
type Gesture = {
  mode: "move" | "resize" | "pan" | "lasso";
  start: Point;
  pageId?: string;
  elementId?: string;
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
  { id: "hand", label: "Hand", shortcut: "H", icon: Hand },
  { id: "lasso", label: "Lasso", shortcut: "L", icon: Lasso },
  { id: "text", label: "Text", shortcut: "T", icon: Type },
  { id: "sticky", label: "Sticky", shortcut: "N", icon: StickyNote },
] as const;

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

function ElementContents({
  element,
  notebookId,
  onChange,
  onChecklistChange,
}: {
  element: NotebookElement;
  notebookId: number;
  onChange: (data: NotebookElementData) => void;
  onChecklistChange: (index: number, checked: boolean) => void;
}) {
  const text = typeof element.data.text === "string" ? element.data.text : "";
  const textArea = (placeholder?: string) => (
    <textarea
      value={text}
      placeholder={placeholder}
      aria-label={`Edit ${element.kind}`}
      onChange={(event) => onChange({ ...element.data, text: event.currentTarget.value })}
    />
  );

  if (element.kind === "text") {
    return <div className="notebook-element-text">{textArea("Write a note…")}</div>;
  }
  if (element.kind === "sticky") {
    return (
      <div className="notebook-element-sticky" style={{ backgroundColor: String(element.data.color ?? STICKY_COLORS[0]) }}>
        <div className="notebook-sticky-colors" aria-label="Sticky note color">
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
        </div>
        {textArea("Your note…")}
      </div>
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
    const assetUrl = `/api/notebooks/${notebookId}/assets/${String(element.data.assetId ?? "")}`;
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
    return (
      <table className="notebook-element-table" aria-label="Editable table">
        <tbody>
          {[0, 1, 2].map((row) => (
            <tr key={row}>
              {[0, 1, 2].map((column) => {
                const index = row * 3 + column;
                return (
                  <td key={column}>
                    <input
                      aria-label={`Table cell ${row + 1}, ${column + 1}`}
                      value={cells[index] ?? ""}
                      onChange={(event) => {
                        const next = [...cells];
                        next[index] = event.currentTarget.value;
                        onChange({ ...element.data, cells: next });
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
            <input aria-label={`List item ${index + 1}`} value={item} onChange={(event) => {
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
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => onChecklistChange(index, !item.checked)}
            >{item.checked ? <Check size={14} /> : null}</button>
            <input aria-label={`Checklist item ${index + 1}`} value={item.label} onChange={(event) => {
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
  selectedIds,
  tool,
  onAddElement,
  onStartGesture,
  onSelect,
  onChangeElement,
  onChecklistChange,
  onDeleteSelected,
  onResizeStart,
  overlayRef,
  lassoRect,
}: {
  page: NotebookPageDocument;
  pageNumber: number;
  notebookId: number;
  selectedIds: string[];
  tool: Tool;
  onAddElement: (point: Point, pageId: string) => void;
  onStartGesture: (event: React.PointerEvent, element: NotebookElement, pageId: string) => void;
  onSelect: (ids: string[]) => void;
  onChangeElement: (id: string, data: NotebookElementData) => void;
  onChecklistChange: (id: string, index: number, checked: boolean) => void;
  onDeleteSelected: () => void;
  onResizeStart: (event: React.PointerEvent, element: NotebookElement, pageId: string) => void;
  overlayRef: (element: HTMLDivElement | null) => void;
  lassoRect: { left: number; top: number; width: number; height: number } | null;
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
        onPointerDown={(event) => {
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
              className={`notebook-element notebook-element--${element.kind}${selected ? " is-selected" : ""}`}
              key={element.id}
              style={{
                left: `${element.x / PAGE_WIDTH * 100}%`,
                top: `${element.y / PAGE_HEIGHT * 100}%`,
                width: `${element.width / PAGE_WIDTH * 100}%`,
                height: `${element.height / PAGE_HEIGHT * 100}%`,
              }}
              onPointerDown={(event) => {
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
                onChange={(data) => onChangeElement(element.id, data)}
                onChecklistChange={(index, checked) => onChecklistChange(element.id, index, checked)}
              />
              {selected && tool === "select" && (
                <>
                  <button className="notebook-element-delete" type="button" aria-label="Delete selected element" onPointerDown={(event) => event.stopPropagation()} onClick={onDeleteSelected}><Trash2 size={13} /></button>
                  <button className="notebook-element-resize" type="button" aria-label="Resize selected element" onPointerDown={(event) => onResizeStart(event, element, page.id)} />
                </>
              )}
            </div>
          );
        })}
        {lassoRect && <div className="notebook-lasso-box" style={{ left: `${lassoRect.left / PAGE_WIDTH * 100}%`, top: `${lassoRect.top / PAGE_HEIGHT * 100}%`, width: `${lassoRect.width / PAGE_WIDTH * 100}%`, height: `${lassoRect.height / PAGE_HEIGHT * 100}%` }} />}
      </div>
    </article>
  );
}

export function NotebookEditor({ notebook }: NotebookEditorProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const [pages, setPages] = useState(notebook.pages);
  const [activePageId, setActivePageId] = useState(notebook.pages[0]?.id ?? "");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [tool, setTool] = useState<Tool>("select");
  const [shapeKind, setShapeKind] = useState<ShapeKind>("rectangle");
  const [zoom, setZoom] = useState(100);
  const [notice, setNotice] = useState("");
  const [saveStatus, setSaveStatus] = useState<SaveStatus>("saved");
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [lassoRect, setLassoRect] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  const pagesRef = useRef(pages);
  const selectedIdsRef = useRef(selectedIds);
  const undoStack = useRef<NotebookPageDocument[][]>([]);
  const redoStack = useRef<NotebookPageDocument[][]>([]);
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
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const activeTool = spaceHeld ? "hand" : tool;

  useEffect(() => {
    pagesRef.current = pages;
  }, [pages]);
  useEffect(() => {
    selectedIdsRef.current = selectedIds;
  }, [selectedIds]);

  const markDirty = useCallback(() => {
    dirtyRef.current = true;
    saveFailedRef.current = false;
    setSaveStatus("saving");
  }, []);

  const commitPages = useCallback((update: (current: NotebookPageDocument[]) => NotebookPageDocument[]) => {
    const current = pagesRef.current;
    const next = update(current);
    if (next === current) return;
    undoStack.current.push(clonePages(current));
    if (undoStack.current.length > 100) undoStack.current.shift();
    setCanUndo(true);
    redoStack.current = [];
    setCanRedo(false);
    pagesRef.current = next;
    setPages(next);
    markDirty();
  }, [markDirty]);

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
      if (!dirtyRef.current) return;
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
          headers: { "Content-Type": "application/json" },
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
  }, [notebook.id]);

  useEffect(() => {
    if (!dirtyRef.current) return;
    const timeout = window.setTimeout(() => void saveDocumentRef.current(), 700);
    return () => window.clearTimeout(timeout);
  }, [pages]);

  useEffect(() => {
    pageRefs.current.get(activePageId)?.scrollIntoView({ behavior: "smooth", block: "center" });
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
        case "v": setTool("select"); break;
        case "h": setTool("hand"); break;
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
  }, [copySelected, deleteSelected, pasteCopied, redo, undo]);

  const getPoint = useCallback((event: PointerEvent | React.PointerEvent, pageId: string): Point => {
    const overlay = overlayRefs.current.get(pageId);
    if (!overlay) return { x: 0, y: 0 };
    const rect = overlay.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * PAGE_WIDTH,
      y: ((event.clientY - rect.top) / rect.height) * PAGE_HEIGHT,
    };
  }, []);

  const addElementAt = useCallback((point: Point, kind?: NotebookElementKind, data?: NotebookElementData, pageId = activePage?.id) => {
    if (!pageId) return;
    const elementKind = kind ?? (tool === "text" ? "text" : tool === "sticky" ? "sticky" : shapeKind);
    const element = initialElement(elementKind, point.x, point.y, data);
    commitPages((current) => updatePageElements(current, pageId, (elements) => [...elements, element]));
    setActivePageId(pageId);
    setSelectedIds([element.id]);
    setTool("select");
  }, [activePage, commitPages, shapeKind, tool]);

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
      gestureRef.current = null;
      setLassoRect(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [getPoint, markDirty]);

  const onCanvasPointerDown = (event: React.PointerEvent, pageId: string) => {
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
      const response = await fetch(`/api/notebooks/${notebook.id}/assets`, { method: "POST", body: form });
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

  async function shareNotebook() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Notebook link copied to clipboard.");
    } catch {
      setNotice("Clipboard access is unavailable in this browser.");
    }
  }

  function addFromMenu(kind: NotebookElementKind) {
    addElementAt({ x: 150, y: 230 }, kind);
    const menu = document.querySelector(".notebook-insert-menu");
    menu?.removeAttribute("open");
  }

  return (
    <main className="notebook-editor">
      <header className="notebook-editor-header">
        <div className="notebook-editor-header-left">
          <Link className="notebook-editor-icon-button" href="/notebooks" aria-label="Back to notebooks" title="Back to notebooks"><ArrowLeft size={19} aria-hidden="true" /></Link>
          <button className={`notebook-editor-icon-button${sidebarOpen ? " is-active" : ""}`} type="button" aria-label={sidebarOpen ? "Hide page sidebar" : "Show page sidebar"} aria-pressed={sidebarOpen} onClick={() => setSidebarOpen((open) => !open)}><PanelLeft size={19} aria-hidden="true" /></button>
          <span className="notebook-editor-divider" aria-hidden="true" />
          <div className="notebook-editor-name" title={notebook.name}><strong>{notebook.name}</strong><span>Notebook</span></div>
          <span className={`notebook-save-status is-${saveStatus}`} role="status">{saveStatus === "saving" ? "Saving…" : saveStatus === "error" ? "Not saved" : "Saved"}</span>
        </div>

        <nav className="notebook-editor-tools" aria-label="Notebook tools">
          <div className="notebook-editor-tool-group">
            {TOOLS.map(({ id, label, shortcut, icon: Icon }) => (
              <button className={`notebook-editor-tool${tool === id ? " is-selected" : ""}`} key={id} type="button" aria-label={`${label} tool (${shortcut})`} aria-pressed={tool === id} title={`${label} · ${shortcut}`} onClick={() => setTool(id)}>
                <Icon size={17} aria-hidden="true" /><span>{label}</span><kbd>{shortcut}</kbd>
              </button>
            ))}
            <details className="notebook-shape-menu">
              <summary className={`notebook-editor-tool${tool === "shape" ? " is-selected" : ""}`} title="Shapes · S" aria-label="Shapes tool (S)"><Shapes size={17} /><span>Shapes</span><kbd>S</kbd></summary>
              <div className="notebook-shape-menu-content">
                {([
                  ["rectangle", "Rectangle", Square],
                  ["ellipse", "Ellipse", Circle],
                  ["line", "Line", Minus],
                  ["arrow", "Arrow", ArrowRight],
                ] as const).map(([kind, label, Icon]) => (
                  <button key={kind} type="button" className={shapeKind === kind ? "is-selected" : ""} onClick={() => { setShapeKind(kind); setTool("shape"); document.querySelector(".notebook-shape-menu")?.removeAttribute("open"); }}>
                    <Icon size={16} />{label}
                  </button>
                ))}
              </div>
            </details>
          </div>
          <span className="notebook-editor-tool-divider" aria-hidden="true" />
          <div className="notebook-editor-tool-group">
            <button className="notebook-editor-tool" type="button" onClick={() => imageInput.current?.click()}><ImagePlus size={17} /><span>Image</span></button>
            <button className="notebook-editor-tool" type="button" onClick={() => fileInput.current?.click()}><Upload size={17} /><span>File</span></button>
          </div>
          <input ref={imageInput} className="notebook-editor-hidden-input" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/avif" aria-label="Upload an image" onChange={(event) => { void uploadFile(event.currentTarget.files?.[0], "image"); event.currentTarget.value = ""; }} />
          <input ref={fileInput} className="notebook-editor-hidden-input" type="file" aria-label="Upload a file" onChange={(event) => { void uploadFile(event.currentTarget.files?.[0], "file"); event.currentTarget.value = ""; }} />
        </nav>

        <div className="notebook-editor-header-right">
          <div className="notebook-edit-history" aria-label="Edit history">
            <button className="notebook-editor-icon-button" type="button" title="Undo · ⌘Z" aria-label="Undo" disabled={!canUndo} onClick={undo}><Undo2 size={17} /></button>
            <button className="notebook-editor-icon-button" type="button" title="Redo · ⇧⌘Z" aria-label="Redo" disabled={!canRedo} onClick={redo}><Redo2 size={17} /></button>
          </div>
          {selectedIds.length > 0 && (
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
          <button className="notebook-editor-add-page" type="button" onClick={() => addPage()}><Plus size={17} /><span>New page</span></button>
          <button className="notebook-editor-share" type="button" onClick={() => void shareNotebook()}><Share2 size={16} /><span>Share</span></button>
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

      <div className={`notebook-editor-body${sidebarOpen ? "" : " sidebar-is-closed"}`}>
        {sidebarOpen && (
          <aside className="notebook-page-sidebar" aria-label="Notebook pages">
            <div className="notebook-page-sidebar-heading"><div><span>YOUR NOTEBOOK</span><strong>Pages <small>{pages.length}</small></strong></div><button className="notebook-editor-icon-button notebook-sidebar-add" type="button" aria-label="Add a new page" onClick={() => addPage()}><Plus size={17} /></button></div>
            <div className="notebook-page-list">
              {pages.map((page, index) => (
                <div className={`notebook-page-list-item${page.id === activePageId ? " is-current" : ""}`} key={page.id}>
                  <button className="notebook-page-thumbnail-button" type="button" aria-label={`Go to page ${index + 1}`} aria-current={page.id === activePageId ? "page" : undefined} onClick={() => { setActivePageId(page.id); setSelectedIds([]); }}>
                    <span className={`notebook-page-thumbnail notebook-page-thumbnail--${page.templateId}`}><i /><i /><i /></span>
                    <span className="notebook-page-thumbnail-caption"><strong>Page {index + 1}</strong><small>{getTemplateName(page.templateId)}</small></span>
                  </button>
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
                </div>
              ))}
            </div>
            <button className="notebook-sidebar-new-page" type="button" onClick={() => addPage()}><Plus size={15} />Add page</button>
            <div className="notebook-page-sidebar-footer"><span className={`notebook-sidebar-status-dot is-${saveStatus}`} />{saveStatus === "saving" ? "Saving changes…" : saveStatus === "error" ? "Save failed" : "All changes saved"}</div>
          </aside>
        )}

        <section className="notebook-workspace" aria-label="Notebook workspace">
          <div className={`notebook-workspace-canvas${activeTool === "hand" ? " is-panning" : ""}`} ref={canvasRef}>
            <div className="notebook-page-stack" style={{ "--page-zoom": zoom / 100 } as React.CSSProperties}>
              {pages.map((page, index) => (
                <div className={`notebook-page-frame${page.id === activePageId ? " is-current" : ""}`} key={page.id} ref={(element) => { if (element) pageRefs.current.set(page.id, element); else pageRefs.current.delete(page.id); }} onPointerDown={(event) => onCanvasPointerDown(event, page.id)} onClick={() => { if (page.id !== activePageId) { setActivePageId(page.id); setSelectedIds([]); } }}>
                  <NotebookPageSurface
                    page={page}
                    pageNumber={index + 1}
                    notebookId={notebook.id}
                    selectedIds={page.id === activePageId ? selectedIds : []}
                    tool={page.id === activePageId ? activeTool : "select"}
                    onAddElement={(point, pageId) => addElementAt(point, undefined, undefined, pageId)}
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
                  />
                  <span className="notebook-workspace-page-count">{String(index + 1).padStart(2, "0")}</span>
                </div>
              ))}
              <button className="notebook-end-add-page" type="button" onClick={() => addPage()}><Plus size={16} />Add another page</button>
            </div>
          </div>
        </section>
      </div>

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

      {notice && <div className="notebook-editor-notice" role="status">{notice}<button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button></div>}
    </main>
  );
}
