"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AiChat01Icon,
  AiSparklesIcon,
  Attachment01Icon,
  Cancel01Icon,
  SentIcon,
} from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import type {
  AgentAction,
  AgentMessage,
  AgentPreviewAction,
} from "@/lib/notebooks/elements";
import {
  addElementToolSchema,
  createPageToolSchema,
  updateElementToolSchema,
} from "@/lib/notebooks/elements";
import type { NotebookPageDocument } from "@/lib/notebook-elements";

type AgentAttachment = {
  id: string;
  name: string;
  text: string;
  size: number;
};

type AgentSidebarProps = {
  notebookId: number;
  activePageId: string;
  pages: NotebookPageDocument[];
  messages: AgentMessage[];
  onMessagesChange: Dispatch<SetStateAction<AgentMessage[]>>;
  previewActions: AgentPreviewAction[];
  onStageAction: (action: AgentAction) => void;
  onStageMarkdown: (markdown: string, kind?: "text" | "sticky") => void;
};

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_FILE_TEXT = 50000;
const MAX_CHAT_TURNS = 12;
const MAX_CHAT_MESSAGES = 24;

function elementText(element: NotebookPageDocument["elements"][number]) {
  const text = typeof element.data.text === "string" ? element.data.text : "";
  if (text) return text;
  if (Array.isArray(element.data.cells)) {
    return element.data.cells.map(String).join(" | ");
  }
  return typeof element.data.fileName === "string" ? element.data.fileName : "";
}

function getCurrentContext(pages: NotebookPageDocument[], activePageId: string) {
  const activePage = pages.find((page) => page.id === activePageId) ?? pages[0];
  const summary = activePage?.elements
    .map((element) => `${element.kind}: ${elementText(element)}`)
    .filter((line) => !line.endsWith(": "))
    .join("\n")
    .slice(0, 12000) || "This page is empty.";
  const pageContext = pages.map((page, pageIndex) => [
    `Page ${pageIndex + 1} (${page.templateId}), id=${page.id}`,
    ...page.elements.map((element) => {
      const contents = elementText(element).slice(0, 500);
      return `- id=${element.id}; kind=${element.kind}; position=(${Math.round(element.x)}, ${Math.round(element.y)}); content=${contents || "(empty)"}`;
    }),
  ].join("\n")).join("\n\n").slice(0, 40000);

  return {
    pageId: activePage?.id ?? activePageId,
    summary,
    pageContext: pageContext || "The notebook has no elements yet.",
    pageIds: pages.map((page) => page.id),
    elementIds: pages.flatMap((page) => page.elements.map((element) => element.id)),
  };
}

function suggestionsFor(summary: string) {
  const suggestions = ["Summarize this page", "Turn this into notes"];
  if (/\b(function|const|let|class|import|def |return|```)\b/i.test(summary)) {
    suggestions.push("Explain the code");
  } else if (/\|.+\|/.test(summary)) {
    suggestions.push("Explain this table");
  } else {
    suggestions.push("Draw a diagram");
  }
  if (summary.trim() !== "This page is empty.") suggestions.push("Find key questions");
  return suggestions.slice(0, 4);
}

async function readDocument(file: File, onProgress: (message: string) => void) {
  const extension = file.name.split(".").pop()?.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (file.type === "application/pdf" || extension === "pdf") {
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
      import.meta.url,
    ).toString();
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(buffer) }).promise;
    try {
      const pages: string[] = [];
      let extractedLength = 0;
      for (let start = 1; start <= pdf.numPages && extractedLength < MAX_FILE_TEXT; start += 8) {
        const end = Math.min(pdf.numPages, start + 7);
        onProgress(`Reading pages ${start}–${end} of ${pdf.numPages}…`);
        const batch = await Promise.all(Array.from({ length: end - start + 1 }, async (_, offset) => {
          const page = await pdf.getPage(start + offset);
          const content = await page.getTextContent();
          const text = content.items
            .flatMap((item) => "str" in item && typeof item.str === "string" ? [item.str] : [])
            .join(" ");
          page.cleanup();
          return text;
        }));
        pages.push(...batch);
        extractedLength += batch.reduce((total, text) => total + text.length, 0);
      }
      return pages.join("\n\n").slice(0, MAX_FILE_TEXT);
    } finally {
      await pdf.destroy();
    }
  }

  if (extension === "docx" || file.type === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
    onProgress("Reading Word document…");
    const mammoth = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    return result.value.slice(0, MAX_FILE_TEXT);
  }

  if (extension === "txt" || extension === "md" || file.type.startsWith("text/")) {
    onProgress("Reading document…");
    return new TextDecoder().decode(buffer).slice(0, MAX_FILE_TEXT);
  }

  throw new Error("Choose a PDF, Word (.docx), text, or Markdown file.");
}

function errorMessage(value: unknown, fallback: string) {
  return typeof value === "object" && value !== null && "message" in value &&
    typeof value.message === "string"
    ? value.message
    : fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseAgentAction(value: unknown): AgentAction | null {
  if (typeof value !== "object" || value === null || !("type" in value) || !("input" in value)) {
    return null;
  }
  if (value.type === "add_element") {
    const parsed = addElementToolSchema.safeParse(value.input);
    const elementId = "elementId" in value ? z.string().uuid().safeParse(value.elementId) : null;
    return parsed.success && elementId?.success
      ? { type: "add_element", input: parsed.data, elementId: elementId.data }
      : null;
  }
  if (value.type === "update_element") {
    const parsed = updateElementToolSchema.safeParse(value.input);
    return parsed.success ? { type: "update_element", input: parsed.data } : null;
  }
  if (value.type === "create_page") {
    const parsed = createPageToolSchema.safeParse(value.input);
    const pageId = "pageId" in value ? z.string().uuid().safeParse(value.pageId) : null;
    return parsed.success && pageId?.success
      ? { type: "create_page", input: parsed.data, pageId: pageId.data }
      : null;
  }
  return null;
}

export function AgentSidebar({
  notebookId,
  activePageId,
  pages,
  messages,
  onMessagesChange,
  previewActions,
  onStageAction,
  onStageMarkdown,
}: AgentSidebarProps) {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState<"reply" | "write">("reply");
  const [model, setModel] = useState<"anthropic/claude-haiku-4.5" | "anthropic/claude-sonnet-4.5">("anthropic/claude-haiku-4.5");
  const [attachments, setAttachments] = useState<AgentAttachment[]>([]);
  const [readingFile, setReadingFile] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [usageStatusReady, setUsageStatusReady] = useState(false);
  const [usageLimitReached, setUsageLimitReached] = useState(false);
  const [upgradeOpen, setUpgradeOpen] = useState(false);
  const [upgradeReason, setUpgradeReason] = useState<"ai" | "pages">("ai");
  const [selection, setSelection] = useState<{ text: string; left: number; top: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const context = getCurrentContext(pages, activePageId);
  const suggestions = suggestionsFor(context.summary);

  useEffect(() => {
    feedRef.current?.scrollTo({ top: feedRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/account/settings")
      .then(async (response) => {
        const result: unknown = await response.json().catch(() => null);
        if (!response.ok || !isRecord(result) || !isRecord(result.subscription)) {
          throw new Error(errorMessage(result, "We couldn't verify your AI usage."));
        }
        const { aiUsage, aiLimit, plan } = result.subscription;
        if (typeof aiUsage !== "number" || !(typeof aiLimit === "number" || aiLimit === null)) {
          throw new Error("The server returned invalid AI usage details.");
        }
        if (!cancelled) {
          setUsageLimitReached(plan === "free" && aiLimit !== null && aiUsage >= aiLimit);
          setUsageStatusReady(true);
        }
      })
      .catch((caught: unknown) => {
        if (!cancelled) {
          setError(caught instanceof Error ? caught.message : "We couldn't verify your AI usage.");
        }
      });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    function dismissSelection(event: MouseEvent) {
      if (!(event.target instanceof Element) || !event.target.closest(".notebook-agent-selection-popover")) {
        setSelection(null);
      }
    }
    document.addEventListener("mousedown", dismissSelection);
    return () => document.removeEventListener("mousedown", dismissSelection);
  }, []);

  const sendMessage = useCallback(async (rawMessage: string) => {
    const message = rawMessage.trim();
    if (!message || sending) return;
    if (!usageStatusReady) {
      setError("We couldn't verify your AI usage yet. Refresh the page and try again.");
      return;
    }
    if (usageLimitReached) {
      setUpgradeOpen(true);
      return;
    }
    if (messages.filter((entry) => entry.role === "user").length >= MAX_CHAT_TURNS) {
      setError("This chat reached its 12-turn limit. Start a new chat to continue.");
      return;
    }
    setInput("");
    setError("");
    setSelection(null);
    setSending(true);

    const refreshed = getCurrentContext(pages, activePageId);
    const userMessage: AgentMessage = { id: crypto.randomUUID(), role: "user", content: message };
    const assistantMessage: AgentMessage = { id: crypto.randomUUID(), role: "assistant", content: "" };
    const recentMessages = messages.slice(-MAX_CHAT_MESSAGES);
    let remainingAttachmentText = 80000;
    onMessagesChange([...recentMessages, userMessage, assistantMessage]);
    let assistantContent = "";

    try {
      const response = await fetch("/api/agent", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          notebookId,
          ...refreshed,
          pageSummary: refreshed.summary,
          pageContext: refreshed.pageContext,
          history: recentMessages.map(({ role, content }) => ({ role, content: content.slice(-4000) })),
          message,
          mode,
          model,
          attachments: attachments.flatMap(({ name, text }) => {
            if (remainingAttachmentText <= 0) return [];
            const included = text.slice(0, remainingAttachmentText);
            remainingAttachmentText -= included.length;
            return [{ name, text: included }];
          }),
        }),
      });
      if (!response.ok) {
        const result: unknown = await response.json().catch(() => null);
        if (isRecord(result) && result.code === "ai_limit_reached") {
          setUsageLimitReached(true);
          setUpgradeReason("ai");
          setUpgradeOpen(true);
        }
        throw new Error(errorMessage(result, "The AI agent could not answer this message."));
      }
      if (!response.body) {
        throw new Error("The AI agent did not return a response stream.");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let done = false;
      const processEvent = (frame: string) => {
        let eventName = "";
        let data = "";
        for (const line of frame.split(/\r?\n/)) {
          if (line.startsWith("event:")) eventName = line.slice(6).trim();
          if (line.startsWith("data:")) data += line.slice(5).trim();
        }
        if (!data) return;
        let payload: unknown;
        try {
          payload = JSON.parse(data);
        } catch {
          return;
        }
        if (eventName === "delta" && typeof payload === "object" && payload !== null && "text" in payload && typeof payload.text === "string") {
          assistantContent += payload.text;
          onMessagesChange((current) => current.map((entry) =>
            entry.id === assistantMessage.id ? { ...entry, content: assistantContent } : entry,
          ));
        } else if (eventName === "action") {
          const action = parseAgentAction(payload);
          if (action) onStageAction(action);
          else setError("The AI returned an invalid notebook action.");
        } else if (eventName === "error") {
          setError(errorMessage(payload, "The AI agent could not finish this response."));
        } else if (
          eventName === "limit" &&
          isRecord(payload) &&
          payload.code === "ai_page_limit_reached"
        ) {
          setUpgradeReason("pages");
          setUpgradeOpen(true);
        } else if (eventName === "done") {
          done = true;
        }
      };

      while (!done) {
        const { value, done: streamDone } = await reader.read();
        if (streamDone) break;
        buffer += decoder.decode(value, { stream: true });
        const frames = buffer.split(/\r?\n\r?\n/);
        buffer = frames.pop() ?? "";
        frames.forEach(processEvent);
      }
      if (buffer) processEvent(buffer);
      if (!assistantContent) {
        onMessagesChange((current) => current.filter((entry) => entry.id !== assistantMessage.id));
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The AI agent could not answer this message.");
      onMessagesChange((current) => current.filter((entry) => entry.id !== assistantMessage.id));
    } finally {
      setSending(false);
    }
  }, [activePageId, attachments, mode, model, messages, notebookId, onMessagesChange, onStageAction, pages, sending, usageLimitReached, usageStatusReady]);

  async function handleFileChange(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      setError("Files must be 5 MB or smaller.");
      return;
    }
    if (attachments.length >= 5) {
      setError("Attach up to five documents per chat.");
      return;
    }
    setError("");
    setReadingFile(`Preparing ${file.name}…`);
    try {
      const text = await readDocument(file, setReadingFile);
      if (!text.trim()) {
        throw new Error("No readable text was found in this file.");
      }
      setAttachments((current) => [
        ...current,
        { id: crypto.randomUUID(), name: file.name, size: file.size, text },
      ]);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "This document could not be read.");
    } finally {
      setReadingFile("");
    }
  }

  function showSelection(event: React.MouseEvent<HTMLDivElement>) {
    const currentSelection = window.getSelection();
    const anchor = currentSelection?.anchorNode;
    const anchorElement = anchor instanceof Element ? anchor : anchor?.parentElement;
    if (!anchorElement?.closest(".notebook-agent-message.is-assistant")) {
      setSelection(null);
      return;
    }
    const selectedText = currentSelection?.toString().trim();
    if (!selectedText || selectedText.length > 8000) {
      setSelection(null);
      return;
    }
    const range = currentSelection?.getRangeAt(0);
    const bounds = range?.getBoundingClientRect();
    if (!bounds) return;
    setSelection({
      text: selectedText,
      left: Math.max(12, Math.min(bounds.left, window.innerWidth - 250)),
      top: Math.max(12, bounds.top - 48),
    });
    event.stopPropagation();
  }

  function followUpWithSelection() {
    if (!selection) return;
    setInput(`Explain this selection and how it relates to the page:\n\n> ${selection.text}`);
    setSelection(null);
    inputRef.current?.focus();
  }

  return (
    <aside className="notebook-agent" aria-label="AI Agent">
      <header className="notebook-agent-header">
        <span className="notebook-agent-mark">
          <HugeiconsIcon icon={AiSparklesIcon} size={18} aria-hidden="true" />
        </span>
        <div className="notebook-agent-heading">
          <strong>AI Agent</strong>
          <span>Page-aware notebook assistant</span>
        </div>
        <label className="notebook-agent-model">
          <span className="sr-only">AI model</span>
          <select value={model} onChange={(event) => {
            setModel(event.currentTarget.value === "anthropic/claude-sonnet-4.5"
              ? "anthropic/claude-sonnet-4.5"
              : "anthropic/claude-haiku-4.5");
          }} disabled={usageLimitReached || !usageStatusReady}>
            <option value="anthropic/claude-haiku-4.5">Haiku</option>
            <option value="anthropic/claude-sonnet-4.5">Sonnet</option>
          </select>
        </label>
      </header>

      <div className="notebook-agent-mode" role="group" aria-label="Agent response mode">
        <button type="button" className={mode === "reply" ? "is-selected" : ""} aria-pressed={mode === "reply"} onClick={() => setMode("reply")}>Reply in chat</button>
        <button type="button" className={mode === "write" ? "is-selected" : ""} aria-pressed={mode === "write"} onClick={() => setMode("write")}>Write to notebook</button>
      </div>

      <div className="notebook-agent-context">
        <HugeiconsIcon icon={AiChat01Icon} size={16} aria-hidden="true" />
        <span>{pages.length} {pages.length === 1 ? "page" : "pages"} in context · refreshed before each message</span>
        {messages.length > 0 && (
          <button
            className="notebook-agent-new-chat"
            type="button"
            disabled={sending}
            onClick={() => { onMessagesChange([]); setError(""); }}
          >
            New chat
          </button>
        )}
      </div>
      <div className="notebook-agent-page-summary">
        <span>Current page</span>
        <p>{context.summary.slice(0, 260)}{context.summary.length > 260 ? "…" : ""}</p>
      </div>

      <div className="notebook-agent-feed" ref={feedRef} onMouseUp={showSelection}>
        {messages.length === 0 ? (
          <div className="notebook-agent-welcome">
            <span className="notebook-agent-welcome-icon"><HugeiconsIcon icon={AiSparklesIcon} size={23} aria-hidden="true" /></span>
            <strong>What would you like to explore?</strong>
            <p>I can read this page, your uploaded documents, and the conversation so far.</p>
            <div className="notebook-agent-suggestions">
              {suggestions.map((suggestion) => (
                <button key={suggestion} type="button" disabled={sending || !usageStatusReady || usageLimitReached} onClick={() => void sendMessage(suggestion)}>{suggestion}</button>
              ))}
            </div>
          </div>
        ) : (
          <div className="notebook-agent-messages">
            {messages.map((message) => (
              <article className={`notebook-agent-message is-${message.role}`} key={message.id}>
                {message.role === "assistant" ? (
                  <>
                    <div className="notebook-agent-mark notebook-agent-message-mark"><HugeiconsIcon icon={AiSparklesIcon} size={15} aria-hidden="true" /></div>
                    <div className="notebook-agent-markdown">
                      {message.content ? (
                        <ReactMarkdown remarkPlugins={[remarkGfm]}>{message.content}</ReactMarkdown>
                      ) : sending ? (
                        <span className="notebook-agent-thinking">Thinking…</span>
                      ) : null}
                    </div>
                    {message.content && (
                      <button className="notebook-agent-add-reply" type="button" onClick={() => onStageMarkdown(message.content)}>
                        Add to notebook
                      </button>
                    )}
                  </>
                ) : (
                  <p>{message.content}</p>
                )}
              </article>
            ))}
          </div>
        )}
        {sending && messages.length > 0 && messages.at(-1)?.role !== "assistant" && (
          <p className="notebook-agent-thinking">Thinking…</p>
        )}
        {previewActions.length > 0 && (
          <div className="notebook-agent-preview-note" role="status">
            {previewActions.length} notebook {previewActions.length === 1 ? "change" : "changes"} staged as a preview. Keep or discard them from the workspace header.
          </div>
        )}
      </div>

      {attachments.length > 0 && (
        <div className="notebook-agent-attachments" aria-label="Attached documents">
          {attachments.map((attachment) => (
            <span className="notebook-agent-attachment" key={attachment.id}>
              <HugeiconsIcon icon={Attachment01Icon} size={14} aria-hidden="true" />
              <span title={attachment.name}>{attachment.name}</span>
              <button type="button" aria-label={`Remove ${attachment.name}`} onClick={() => setAttachments((current) => current.filter((item) => item.id !== attachment.id))}>
                <HugeiconsIcon icon={Cancel01Icon} size={13} aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      {readingFile && <p className="notebook-agent-reading" role="status">{readingFile}</p>}
      {error && <p className="notebook-agent-error" role="alert">{error}</p>}

      <form className="notebook-agent-composer" onSubmit={(event) => { event.preventDefault(); void sendMessage(input); }}>
        <div className="notebook-agent-composer-tools">
          <span>{mode === "write" ? "Actions are previewed before saving" : "Ask about the page or your documents"}</span>
          <span>{model.includes("haiku") ? "Haiku · quick" : "Sonnet · detailed"}</span>
        </div>
        <textarea
          ref={inputRef}
          value={input}
          rows={3}
          maxLength={12000}
          disabled={!usageStatusReady || usageLimitReached}
          aria-label="Message the AI Agent"
          placeholder={usageLimitReached
            ? "Your monthly AI limit has been reached."
            : mode === "write" ? "What should I add or change?" : "Ask anything about your page…"}
          onChange={(event) => setInput(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              void sendMessage(input);
            }
          }}
        />
        <div className="notebook-agent-composer-footer">
          <input
            ref={fileInput}
            className="notebook-agent-file-input"
            type="file"
            accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain,text/markdown"
            aria-label="Attach PDF, Word, text, or Markdown document"
            onChange={(event) => { void handleFileChange(event.currentTarget.files?.[0]); event.currentTarget.value = ""; }}
          />
          <Button type="button" variant="ghost" size="sm" disabled={sending || !usageStatusReady || usageLimitReached || Boolean(readingFile) || attachments.length >= 5} onClick={() => fileInput.current?.click()}>
            <HugeiconsIcon icon={Attachment01Icon} size={16} aria-hidden="true" />
            Attach
          </Button>
          <span className="notebook-agent-file-limit">PDF / DOCX · 5 MB max</span>
          <Button className="notebook-agent-send" type="submit" size="sm" disabled={sending || !usageStatusReady || usageLimitReached || !input.trim() || Boolean(readingFile)}>
            {sending ? "Thinking" : "Send"}
            <HugeiconsIcon icon={SentIcon} size={15} aria-hidden="true" />
          </Button>
        </div>
      </form>

      {selection && (
        <div
          className="notebook-agent-selection-popover"
          role="toolbar"
          aria-label="Selected reply text actions"
          style={{ left: selection.left, top: selection.top }}
          onMouseDown={(event) => event.preventDefault()}
        >
          <button type="button" onClick={() => { onStageMarkdown(selection.text, "text"); setSelection(null); }}>Add selection</button>
          <button type="button" onClick={() => { onStageMarkdown(selection.text, "sticky"); setSelection(null); }}>Add as sticky</button>
          <button type="button" onClick={followUpWithSelection}>Ask follow-up</button>
        </div>
      )}
      <UpgradeDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        reason={upgradeReason}
      />
    </aside>
  );
}
