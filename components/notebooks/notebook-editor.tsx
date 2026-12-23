"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { HugeiconsIcon } from "@hugeicons/react";
import {
  Add01Icon,
  AiMagicIcon,
  ArrowLeft01Icon,
  BrushIcon,
  Copy01Icon,
  Cursor01Icon,
  Delete02Icon,
  EraserIcon,
  FileUploadIcon,
  ImageUploadIcon,
  MoreHorizontalIcon,
  PanelLeftIcon,
  PencilEdit01Icon,
  Share01Icon,
  StickyNote01Icon,
  TextIcon,
  ZoomInIcon,
  ZoomOutIcon,
} from "@hugeicons/core-free-icons";
import {
  NOTEBOOK_TEMPLATES,
  type NotebookTemplateId,
} from "@/lib/notebook-options";

type NotebookEditorProps = {
  notebook: {
    id: number;
    name: string;
    templateId: NotebookTemplateId;
  };
};

type NotebookPage = {
  id: number;
  templateId: NotebookTemplateId;
};

const editorTools = [
  { id: "cursor", label: "Cursor", icon: Cursor01Icon },
  { id: "ai-cursor", label: "AI Cursor", icon: AiMagicIcon },
  { id: "text", label: "Text", icon: TextIcon },
  { id: "sticky", label: "Sticky Notes", icon: StickyNote01Icon },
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

function NotebookPageSurface({
  page,
  pageNumber,
}: {
  page: NotebookPage;
  pageNumber: number;
}) {
  const templateName = getTemplateName(page.templateId);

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
          <div className="notebook-paper-planner-grid">
            <span>PRIORITIES</span>
            <span>NOTES</span>
            <span>IDEAS</span>
            <i />
            <i />
            <i />
          </div>
          <div className="notebook-paper-planner-lines">
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      ) : (
        <div className="notebook-paper-blank" aria-hidden="true">
          {page.templateId !== "blank" && (
            <span className="notebook-paper-template-name">{templateName}</span>
          )}
        </div>
      )}
      <span className="notebook-paper-page-number" aria-hidden="true">
        {pageNumber}
      </span>
    </article>
  );
}

export function NotebookEditor({ notebook }: NotebookEditorProps) {
  const [pages, setPages] = useState<NotebookPage[]>([
    { id: 1, templateId: notebook.templateId },
  ]);
  const [activePageId, setActivePageId] = useState(1);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [activeTool, setActiveTool] = useState<string>("cursor");
  const [zoom, setZoom] = useState(100);
  const [notice, setNotice] = useState("");
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const imageInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    pageRefs.current.get(activePageId)?.scrollIntoView({
      behavior: "smooth",
      block: "center",
    });
  }, [activePageId]);

  function addPage(afterId?: number) {
    const newId = Math.max(0, ...pages.map((page) => page.id)) + 1;
    const newPage = { id: newId, templateId: notebook.templateId };
    const insertAt = afterId
      ? pages.findIndex((page) => page.id === afterId) + 1
      : pages.length;
    const nextPages = [...pages];
    nextPages.splice(insertAt, 0, newPage);
    setPages(nextPages);
    setActivePageId(newId);
    setNotice("");
  }

  function duplicatePage(page: NotebookPage) {
    const newId = Math.max(0, ...pages.map((item) => item.id)) + 1;
    const pageIndex = pages.findIndex((item) => item.id === page.id);
    const nextPages = [...pages];
    nextPages.splice(pageIndex + 1, 0, { ...page, id: newId });
    setPages(nextPages);
    setActivePageId(newId);
    setNotice("");
  }

  function deletePage(pageId: number) {
    if (pages.length <= 1) {
      return;
    }
    const pageIndex = pages.findIndex((page) => page.id === pageId);
    const nextPages = pages.filter((page) => page.id !== pageId);
    setPages(nextPages);
    if (activePageId === pageId) {
      setActivePageId(nextPages[Math.min(pageIndex, nextPages.length - 1)].id);
    }
    setNotice("");
  }

  function changePageTemplate(pageId: number, templateId: NotebookTemplateId) {
    setPages((current) =>
      current.map((page) =>
        page.id === pageId ? { ...page, templateId } : page,
      ),
    );
    setNotice("");
  }

  async function shareNotebook() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setNotice("Notebook link copied to clipboard.");
    } catch {
      setNotice("Clipboard access is unavailable in this browser.");
    }
  }

  function reportSelectedFile(file: File | undefined, type: string) {
    if (file) {
      setNotice(`${type} selected: ${file.name}`);
    }
  }

  return (
    <main className="notebook-editor">
      <header className="notebook-editor-header">
        <div className="notebook-editor-header-left">
          <Link className="notebook-editor-icon-button" href="/notebooks" aria-label="Back to notebooks" title="Back to notebooks">
            <HugeiconsIcon icon={ArrowLeft01Icon} size={20} aria-hidden="true" />
          </Link>
          <button
            className={`notebook-editor-icon-button${sidebarOpen ? " is-active" : ""}`}
            type="button"
            aria-label={sidebarOpen ? "Hide page sidebar" : "Show page sidebar"}
            aria-pressed={sidebarOpen}
            title={sidebarOpen ? "Hide page sidebar" : "Show page sidebar"}
            onClick={() => setSidebarOpen((open) => !open)}
          >
            <HugeiconsIcon icon={PanelLeftIcon} size={20} aria-hidden="true" />
          </button>
          <span className="notebook-editor-divider" aria-hidden="true" />
          <div className="notebook-editor-name" title={notebook.name}>
            <strong>{notebook.name}</strong>
            <span>Notebook</span>
          </div>
        </div>

        <nav className="notebook-editor-tools" aria-label="Notebook tools">
          <div className="notebook-editor-tool-group">
            {editorTools.map((tool) => (
              <button
                className={`notebook-editor-tool${activeTool === tool.id ? " is-selected" : ""}`}
                key={tool.id}
                type="button"
                aria-pressed={activeTool === tool.id}
                onClick={() => setActiveTool(tool.id)}
              >
                <HugeiconsIcon icon={tool.icon} size={18} aria-hidden="true" />
                <span>{tool.label}</span>
              </button>
            ))}
          </div>
          <span className="notebook-editor-tool-divider" aria-hidden="true" />
          <div className="notebook-editor-tool-group">
            <button
              className="notebook-editor-tool"
              type="button"
              onClick={() => imageInput.current?.click()}
            >
              <HugeiconsIcon icon={ImageUploadIcon} size={18} aria-hidden="true" />
              <span>Image upload</span>
            </button>
            <button
              className="notebook-editor-tool"
              type="button"
              onClick={() => fileInput.current?.click()}
            >
              <HugeiconsIcon icon={FileUploadIcon} size={18} aria-hidden="true" />
              <span>File upload</span>
            </button>
          </div>
          <input
            ref={imageInput}
            className="notebook-editor-hidden-input"
            type="file"
            accept="image/*"
            aria-label="Upload an image"
            onChange={(event) => {
              reportSelectedFile(event.currentTarget.files?.[0], "Image");
              event.currentTarget.value = "";
            }}
          />
          <input
            ref={fileInput}
            className="notebook-editor-hidden-input"
            type="file"
            aria-label="Upload a file"
            onChange={(event) => {
              reportSelectedFile(event.currentTarget.files?.[0], "File");
              event.currentTarget.value = "";
            }}
          />
        </nav>

        <div className="notebook-editor-header-right">
          <div className="notebook-editor-zoom" aria-label={`Zoom ${zoom}%`}>
            <button
              className="notebook-editor-icon-button"
              type="button"
              aria-label="Zoom out"
              title="Zoom out"
              disabled={zoom <= 70}
              onClick={() => setZoom((current) => Math.max(70, current - 10))}
            >
              <HugeiconsIcon icon={ZoomOutIcon} size={18} aria-hidden="true" />
            </button>
            <span>{zoom}%</span>
            <button
              className="notebook-editor-icon-button"
              type="button"
              aria-label="Zoom in"
              title="Zoom in"
              disabled={zoom >= 130}
              onClick={() => setZoom((current) => Math.min(130, current + 10))}
            >
              <HugeiconsIcon icon={ZoomInIcon} size={18} aria-hidden="true" />
            </button>
          </div>
          <button className="notebook-editor-add-page" type="button" onClick={() => addPage()}>
            <HugeiconsIcon icon={Add01Icon} size={18} aria-hidden="true" />
            <span>New page</span>
          </button>
          <button
            className="notebook-editor-share"
            type="button"
            onClick={shareNotebook}
          >
            <HugeiconsIcon icon={Share01Icon} size={17} aria-hidden="true" />
            <span>Share</span>
          </button>
          <details className="notebook-editor-options">
            <summary className="notebook-editor-icon-button" aria-label="More notebook options" title="More options">
              <HugeiconsIcon icon={MoreHorizontalIcon} size={20} aria-hidden="true" />
            </summary>
            <div className="notebook-editor-options-menu">
              <button type="button" onClick={() => setZoom(100)}>Reset zoom</button>
              <Link href="/notebooks">Back to your notebooks</Link>
            </div>
          </details>
        </div>
      </header>

      <div className={`notebook-editor-body${sidebarOpen ? "" : " sidebar-is-closed"}`}>
        {sidebarOpen && (
          <aside className="notebook-page-sidebar" aria-label="Notebook pages">
            <div className="notebook-page-sidebar-heading">
              <div>
                <span>YOUR NOTEBOOK</span>
                <strong>Pages <small>{pages.length}</small></strong>
              </div>
              <button
                className="notebook-editor-icon-button notebook-sidebar-add"
                type="button"
                aria-label="Add a new page"
                title="Add a new page"
                onClick={() => addPage()}
              >
                <HugeiconsIcon icon={Add01Icon} size={18} aria-hidden="true" />
              </button>
            </div>
            <div className="notebook-page-list">
              {pages.map((page, index) => (
                <div
                  className={`notebook-page-list-item${page.id === activePageId ? " is-current" : ""}`}
                  key={page.id}
                >
                  <button
                    className="notebook-page-thumbnail-button"
                    type="button"
                    aria-label={`Go to page ${index + 1}`}
                    aria-current={page.id === activePageId ? "page" : undefined}
                    onClick={() => setActivePageId(page.id)}
                  >
                    <span className={`notebook-page-thumbnail notebook-page-thumbnail--${page.templateId}`}>
                      <i />
                      <i />
                      <i />
                    </span>
                    <span className="notebook-page-thumbnail-caption">
                      <strong>Page {index + 1}</strong>
                      <small>{getTemplateName(page.templateId)}</small>
                    </span>
                  </button>
                  <details className="notebook-page-menu">
                    <summary aria-label={`Options for page ${index + 1}`} title="Page options">
                      <HugeiconsIcon icon={MoreHorizontalIcon} size={17} aria-hidden="true" />
                    </summary>
                    <div className="notebook-page-menu-content">
                      <button type="button" onClick={() => addPage(page.id)}>
                        <HugeiconsIcon icon={Add01Icon} size={15} aria-hidden="true" />
                        Add page after
                      </button>
                      <button type="button" onClick={() => duplicatePage(page)}>
                        <HugeiconsIcon icon={Copy01Icon} size={15} aria-hidden="true" />
                        Duplicate page
                      </button>
                      <details className="notebook-template-menu">
                        <summary>
                          <HugeiconsIcon icon={PencilEdit01Icon} size={15} aria-hidden="true" />
                          Change template
                        </summary>
                        <div>
                          {NOTEBOOK_TEMPLATES.map((template) => (
                            <button
                              className={template.id === page.templateId ? "is-selected" : ""}
                              key={template.id}
                              type="button"
                              onClick={(event) => {
                                changePageTemplate(page.id, template.id);
                                event.currentTarget.closest("details")?.removeAttribute("open");
                              }}
                            >
                              {template.name}
                            </button>
                          ))}
                        </div>
                      </details>
                      <button
                        className="is-destructive"
                        type="button"
                        disabled={pages.length === 1}
                        onClick={() => deletePage(page.id)}
                      >
                        <HugeiconsIcon icon={Delete02Icon} size={15} aria-hidden="true" />
                        Delete page
                      </button>
                    </div>
                  </details>
                </div>
              ))}
            </div>
            <button className="notebook-sidebar-new-page" type="button" onClick={() => addPage()}>
              <HugeiconsIcon icon={Add01Icon} size={16} aria-hidden="true" />
              Add page
            </button>
            <div className="notebook-page-sidebar-footer">
              <span className="notebook-sidebar-status-dot" />
              All changes are local for now
            </div>
          </aside>
        )}

        <section className="notebook-workspace" aria-label="Notebook workspace">
          <div className="notebook-workspace-canvas">
            <div className="notebook-page-stack" style={{ "--page-zoom": zoom / 100 } as React.CSSProperties}>
              {pages.map((page, index) => (
                <div
                  className={`notebook-page-frame${page.id === activePageId ? " is-current" : ""}`}
                  key={page.id}
                  ref={(element) => {
                    if (element) {
                      pageRefs.current.set(page.id, element);
                    } else {
                      pageRefs.current.delete(page.id);
                    }
                  }}
                  onClick={() => setActivePageId(page.id)}
                >
                  <NotebookPageSurface page={page} pageNumber={index + 1} />
                  <span className="notebook-workspace-page-count">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                </div>
              ))}
              <button className="notebook-end-add-page" type="button" onClick={() => addPage()}>
                <HugeiconsIcon icon={Add01Icon} size={17} aria-hidden="true" />
                Add another page
              </button>
            </div>
          </div>
        </section>
      </div>

      <div className="notebook-drawing-island" aria-label="Drawing tools, coming soon">
        <button type="button" aria-label="Pen tool (coming soon)" title="Pen · coming soon" disabled>
          <HugeiconsIcon icon={PencilEdit01Icon} size={19} aria-hidden="true" />
        </button>
        <button type="button" aria-label="Brush tool (coming soon)" title="Brush · coming soon" disabled>
          <HugeiconsIcon icon={BrushIcon} size={19} aria-hidden="true" />
        </button>
        <span aria-hidden="true" />
        <button type="button" aria-label="Eraser tool (coming soon)" title="Eraser · coming soon" disabled>
          <HugeiconsIcon icon={EraserIcon} size={19} aria-hidden="true" />
        </button>
        <span className="notebook-drawing-island-label">Drawing tools coming soon</span>
      </div>

      {notice && (
        <div className="notebook-editor-notice" role="status">
          {notice}
          <button type="button" aria-label="Dismiss message" onClick={() => setNotice("")}>×</button>
        </div>
      )}
    </main>
  );
}
