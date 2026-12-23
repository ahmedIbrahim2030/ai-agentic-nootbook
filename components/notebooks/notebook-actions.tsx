"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  FileImage,
  FileText,
  LoaderCircle,
  Mail,
  Trash2,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { createPdf, createZip } from "@/lib/notebook-export-formats";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

type SharePermission = "read" | "edit";

type ShareLink = {
  id: number;
  email: string | null;
  permission: string;
  token: string;
  createdAt: string;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function getMessage(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.message === "string"
    ? value.message
    : fallback;
}

function shareUrl(token: string) {
  return `${window.location.origin}/shared/${token}`;
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function asArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

async function renderPage(frame: HTMLElement, format: "image/png" | "image/jpeg") {
  const paper = frame.querySelector<HTMLElement>(".notebook-paper");
  if (!paper) {
    throw new Error("A notebook page could not be rendered for export.");
  }
  await document.fonts.ready;
  for (const image of Array.from(paper.querySelectorAll("img"))) {
    await image.decode();
    if (!image.naturalWidth) {
      throw new Error("An image on this page could not be loaded for export.");
    }
  }

  const clone = paper.cloneNode(true) as HTMLElement;
  const originals = [paper, ...Array.from(paper.querySelectorAll<HTMLElement>("*"))];
  const clones = [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("*"))];
  originals.forEach((original, index) => {
    const copy = clones[index];
    const computed = window.getComputedStyle(original);
    for (const property of Array.from(computed)) {
      copy.style.setProperty(property, computed.getPropertyValue(property));
    }
    copy.classList.remove("is-selected", "is-ai-preview");
    if (copy instanceof HTMLImageElement && original instanceof HTMLImageElement) {
      copy.src = original.currentSrc || original.src;
    }
  });

  clone.querySelectorAll(".notebook-element-delete, .notebook-element-resize, .notebook-sticky-colors, .notebook-lasso-box")
    .forEach((element) => element.remove());
  clone.querySelectorAll("textarea, input").forEach((control) => {
    const replacement = document.createElement("div");
    replacement.textContent = control instanceof HTMLInputElement || control instanceof HTMLTextAreaElement
      ? control.value
      : "";
    replacement.style.cssText = (control as HTMLElement).style.cssText;
    replacement.style.whiteSpace = "pre-wrap";
    replacement.style.overflow = "hidden";
    control.replaceWith(replacement);
  });
  clone.querySelectorAll("iframe").forEach((frameElement) => {
    const fallback = document.createElement("div");
    fallback.textContent = frameElement.getAttribute("title") || "Embedded content";
    fallback.style.cssText = (frameElement as HTMLElement).style.cssText;
    frameElement.replaceWith(fallback);
  });
  clone.style.setProperty("width", "760px");
  clone.style.setProperty("height", "1000px");
  clone.style.setProperty("min-height", "0");
  clone.style.setProperty("aspect-ratio", "auto");
  clone.style.setProperty("box-shadow", "none");
  clone.style.setProperty("border-radius", "0");
  clone.style.setProperty("cursor", "default");
  clone.setAttribute("xmlns", "http://www.w3.org/1999/xhtml");

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1520" height="2000" viewBox="0 0 760 1000"><foreignObject width="760" height="1000">${new XMLSerializer().serializeToString(clone)}</foreignObject></svg>`;
  const svgUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const image = new Image();
    image.src = svgUrl;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = 1520;
    canvas.height = 2000;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Your browser could not prepare the notebook export.");
    }
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error("The page image could not be created.")),
        format,
        0.94,
      );
    });
    return new Uint8Array(await blob.arrayBuffer());
  } finally {
    URL.revokeObjectURL(svgUrl);
  }
}

type ExportKind = "notebook-pdf" | "pages-zip" | "current-image" | "current-pdf";

const EXPORT_CHOICES: Array<{
  kind: ExportKind;
  title: string;
  description: string;
  icon: LucideIcon;
}> = [
  { kind: "notebook-pdf", title: "Entire notebook as PDF", description: "A PDF with every page in order.", icon: FileText },
  { kind: "pages-zip", title: "All pages as images", description: "A ZIP containing a PNG for each page.", icon: FileImage },
  { kind: "current-image", title: "Current page as image", description: "Download the selected page as a PNG.", icon: FileImage },
  { kind: "current-pdf", title: "Current page as PDF", description: "Download only the selected page as a PDF.", icon: FileText },
];

function safeFilename(value: string) {
  return value.trim().replace(/[^\p{L}\p{N}._-]+/gu, "-").replace(/^-+|-+$/g, "") || "notebook";
}

export function NotebookExportDialog({
  open,
  onOpenChange,
  notebookName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notebookName: string;
}) {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);

  async function runExport(kind: ExportKind) {
    setBusy(true);
    setProgress(0);
    setError("");
    setComplete(false);
    await new Promise((resolve) => window.setTimeout(resolve, 50));

    try {
      const pageFrames = Array.from(document.querySelectorAll<HTMLElement>(".notebook-page-frame"));
      const frames = kind === "current-image" || kind === "current-pdf"
        ? pageFrames.filter((frame) => frame.classList.contains("is-current"))
        : pageFrames;
      if (!frames.length) {
        throw new Error("There are no notebook pages available to export.");
      }

      const images: Uint8Array[] = [];
      for (const [index, frame] of frames.entries()) {
        setMessage(`Preparing page ${index + 1} of ${frames.length}…`);
        const image = await renderPage(
          frame,
          kind === "current-image" || kind === "pages-zip" ? "image/png" : "image/jpeg",
        );
        images.push(image);
        setProgress(Math.round(((index + 1) / frames.length) * 90));
      }

      const baseName = safeFilename(notebookName);
      if (kind === "current-image") {
        downloadBlob(new Blob([asArrayBuffer(images[0])], { type: "image/png" }), `${baseName}-page.png`);
      } else if (kind === "pages-zip") {
        const files = images.map((bytes, index) => ({
          name: `page-${String(index + 1).padStart(2, "0")}.png`,
          bytes,
        }));
        downloadBlob(createZip(files), `${baseName}-pages.zip`);
      } else {
        downloadBlob(createPdf(images), `${baseName}${kind === "current-pdf" ? "-page" : ""}.pdf`);
      }
      setProgress(100);
      setMessage("Your download is ready.");
      setComplete(true);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : "We couldn't export this notebook.");
      setMessage("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!busy) onOpenChange(nextOpen);
      }}
    >
      <DialogContent
        className="notebook-action-dialog"
        showCloseButton={!busy}
        aria-describedby="notebook-export-description"
      >
        <div className="notebook-action-heading">
          <span className="notebook-action-icon"><Download size={18} aria-hidden="true" /></span>
          <div>
            <DialogTitle className="notebook-action-title">Export notebook</DialogTitle>
            <DialogDescription id="notebook-export-description" className="notebook-action-description">
              Choose a format for “{notebookName}”.
            </DialogDescription>
          </div>
        </div>
        {busy ? (
          <div className="notebook-export-progress">
            <div className="notebook-export-progress-label">
              <LoaderCircle className="notebook-action-spinner" size={17} aria-hidden="true" />
              <span>{message}</span>
              <strong>{progress}%</strong>
            </div>
            <progress max={100} value={progress} aria-label="Export progress" />
          </div>
        ) : complete ? (
          <div className="notebook-export-complete" role="status">
            <Check size={18} aria-hidden="true" />
            <span>{message}</span>
            <button type="button" onClick={() => onOpenChange(false)}>Done</button>
          </div>
        ) : (
          <div className="notebook-export-options">
            {EXPORT_CHOICES.map(({ kind, title, description, icon: Icon }) => (
              <button key={kind} type="button" onClick={() => void runExport(kind)}>
                <Icon size={18} aria-hidden="true" />
                <span><strong>{title}</strong><small>{description}</small></span>
              </button>
            ))}
          </div>
        )}
        {error && <p className="notebook-action-error" role="alert">{error}</p>}
      </DialogContent>
    </Dialog>
  );
}

export function NotebookShareDialog({
  open,
  onOpenChange,
  notebookId,
  notebookName,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  notebookId: number;
  notebookName: string;
}) {
  const [permission, setPermission] = useState<SharePermission>("read");
  const [email, setEmail] = useState("");
  const [shares, setShares] = useState<ShareLink[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [invite, setInvite] = useState<ShareLink | null>(null);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    void fetch(`/api/notebooks/${notebookId}/shares`, { signal: controller.signal })
      .then(async (response) => {
        const result = await readJson(response);
        if (!response.ok) {
          throw new Error(getMessage(result, "We couldn't load sharing settings."));
        }
        if (!isRecord(result) || !Array.isArray(result.shares)) {
          throw new Error("The server returned invalid sharing settings.");
        }
        setError("");
        const loadedShares = result.shares.filter((item): item is ShareLink =>
          isRecord(item) &&
          typeof item.id === "number" &&
          typeof item.token === "string" &&
          (typeof item.email === "string" || item.email === null) &&
          typeof item.permission === "string" &&
          typeof item.createdAt === "string",
        );
        setShares(loadedShares);
        const anyoneLink = loadedShares.find((share) => share.email === null);
        if (anyoneLink) {
          setPermission(anyoneLink.permission === "edit" ? "edit" : "read");
        }
      })
      .catch((loadError) => {
        if (loadError instanceof DOMException && loadError.name === "AbortError") return;
        setError(loadError instanceof Error ? loadError.message : "We couldn't load sharing settings.");
        setShares([]);
      });
    return () => controller.abort();
  }, [notebookId, open]);

  async function saveShare(targetEmail: string | null) {
    setSaving(true);
    setError("");
    setStatus("");
    try {
      const response = await fetch(`/api/notebooks/${notebookId}/shares`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: targetEmail, permission }),
      });
      const result = await readJson(response);
      if (!response.ok || !isRecord(result) || !isRecord(result.share)) {
        throw new Error(getMessage(result, "We couldn't update sharing settings."));
      }
      const value = result.share;
      if (
        typeof value.id !== "number" ||
        typeof value.token !== "string" ||
        (typeof value.email !== "string" && value.email !== null) ||
        typeof value.permission !== "string" ||
        typeof value.createdAt !== "string"
      ) {
        throw new Error("The server returned an invalid share link.");
      }
      const share = value as ShareLink;
      setShares((current) => [share, ...(current ?? []).filter((item) => item.id !== share.id)]);
      setInvite(share);
      return share;
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "We couldn't update sharing settings.");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function copyShare(share: ShareLink) {
    try {
      await navigator.clipboard.writeText(shareUrl(share.token));
      setStatus("Share link copied.");
    } catch {
      setError("Clipboard access is unavailable. Copy the link from the invite below.");
    }
  }

  async function copyGeneralLink() {
    const share = await saveShare(null);
    if (share) await copyShare(share);
  }

  async function createEmailInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetEmail = email.trim().toLowerCase();
    if (!targetEmail) {
      setError("Enter an email address to create an invite.");
      return;
    }
    const share = await saveShare(targetEmail);
    if (share) {
      setEmail(targetEmail);
      setStatus("Invite link created. Open an email draft to send it.");
    }
  }

  async function revokeShare(share: ShareLink) {
    setError("");
    try {
      const response = await fetch(`/api/notebooks/${notebookId}/shares/${share.id}`, {
        method: "DELETE",
      });
      const result = await readJson(response);
      if (!response.ok) {
        throw new Error(getMessage(result, "We couldn't revoke this share link."));
      }
      setShares((current) => (current ?? []).filter((item) => item.id !== share.id));
      if (invite?.id === share.id) setInvite(null);
      if (share.email === null) setPermission("read");
      setStatus("Share link revoked.");
    } catch (revokeError) {
      setError(revokeError instanceof Error ? revokeError.message : "We couldn't revoke this share link.");
    }
  }

  const emailDraftUrl = invite?.email
    ? `mailto:${encodeURIComponent(invite.email)}?subject=${encodeURIComponent(`Join my notebook: ${notebookName}`)}&body=${encodeURIComponent(`I'd like to share “${notebookName}” with you. Open this link to access it:\n\n${shareUrl(invite.token)}\n\nAccess: ${invite.permission === "edit" ? "Editable" : "Read only"}.`)}`
    : "";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="notebook-action-dialog notebook-share-dialog"
        aria-describedby="notebook-share-description"
      >
        <div className="notebook-action-heading">
          <span className="notebook-action-icon"><Users size={18} aria-hidden="true" /></span>
          <div>
            <DialogTitle className="notebook-action-title">Share notebook</DialogTitle>
            <DialogDescription id="notebook-share-description" className="notebook-action-description">
              Invite someone to “{notebookName}” or copy a shareable link.
            </DialogDescription>
          </div>
        </div>

        <form className="notebook-share-form" onSubmit={(event) => void createEmailInvite(event)}>
          <label htmlFor="notebook-share-email">Share with an email address</label>
          <div className="notebook-share-email-row">
            <input
              id="notebook-share-email"
              type="email"
              autoComplete="email"
              placeholder="name@example.com"
              value={email}
              onChange={(event) => setEmail(event.currentTarget.value)}
              maxLength={254}
            />
            <label className="sr-only" htmlFor="notebook-share-permission">Access permission</label>
            <select
              id="notebook-share-permission"
              value={permission}
              onChange={(event) => setPermission(event.currentTarget.value === "edit" ? "edit" : "read")}
            >
              <option value="read">Read only</option>
              <option value="edit">Editable</option>
            </select>
          </div>
          <button className="notebook-share-primary" type="submit" disabled={saving || !email.trim()}>
            <Mail size={15} aria-hidden="true" />
            {saving ? "Creating invite…" : "Create email invite"}
          </button>
          <p className="notebook-share-hint">The invite is restricted to this email. You can copy its link or open an email draft to send it.</p>
        </form>

        <div className="notebook-share-divider"><span>OR</span></div>
        <div className="notebook-share-link-row">
          <div>
            <strong>Anyone with the link</strong>
            <span>Access: {permission === "edit" ? "Editable" : "Read only"}</span>
          </div>
          <button type="button" onClick={() => void copyGeneralLink()} disabled={saving}>
            <Copy size={15} aria-hidden="true" /> Copy link
          </button>
        </div>

        {invite && (
          <div className="notebook-share-invite" role="status">
            <span>{shareUrl(invite.token)}</span>
            <div>
              <button type="button" onClick={() => void copyShare(invite)}><Copy size={14} />Copy</button>
              {emailDraftUrl && <a href={emailDraftUrl}><Mail size={14} />Open email draft</a>}
            </div>
          </div>
        )}

        {shares === null && <p className="notebook-share-loading"><LoaderCircle size={15} className="notebook-action-spinner" />Loading shared links…</p>}
        {Boolean(shares?.length) && (
          <div className="notebook-share-existing">
            <h3>People with access</h3>
            {shares?.map((share) => (
              <div className="notebook-share-existing-item" key={share.id}>
                <span><strong>{share.email || "Anyone with the link"}</strong><small>{share.permission === "edit" ? "Editable" : "Read only"}</small></span>
                <button type="button" aria-label={`Copy link for ${share.email || "anyone with the link"}`} onClick={() => void copyShare(share)}><Copy size={14} /></button>
                <button type="button" aria-label={`Revoke access for ${share.email || "anyone with the link"}`} onClick={() => void revokeShare(share)}><Trash2 size={14} /></button>
              </div>
            ))}
          </div>
        )}

        {status && <p className="notebook-action-status" role="status"><Check size={14} />{status}</p>}
        {error && <p className="notebook-action-error" role="alert"><X size={14} />{error}</p>}
      </DialogContent>
    </Dialog>
  );
}
