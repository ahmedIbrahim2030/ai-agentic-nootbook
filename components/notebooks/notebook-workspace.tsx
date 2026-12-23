"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  CreditCard,
  FileText,
  LogOut,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { SignOutButton } from "@/components/auth/sign-out-button";
import { UpgradeDialog } from "@/components/billing/upgrade-dialog";
import {
  isNotebookCoverId,
  isNotebookTemplateId,
  NOTEBOOK_TEMPLATES,
  type NotebookShelfItem,
} from "@/lib/notebook-options";
import {
  NotebookDialog,
  type NotebookFormValues,
} from "@/components/notebooks/notebook-dialog";

type NotebookWorkspaceProps = {
  user: {
    name?: string | null;
    email: string;
  };
  initialNotebooks: NotebookShelfItem[];
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function parseNotebookResponse(value: unknown): NotebookShelfItem | null {
  if (!isRecord(value) || !isRecord(value.notebook)) {
    return null;
  }
  const notebook = value.notebook;
  if (
    typeof notebook.id !== "number" ||
    typeof notebook.name !== "string" ||
    !isNotebookCoverId(notebook.coverId) ||
    !isNotebookTemplateId(notebook.templateId) ||
    !(typeof notebook.coverUrl === "string" || notebook.coverUrl === null) ||
    typeof notebook.updatedAt !== "string"
  ) {
    return null;
  }

  return {
    id: notebook.id,
    name: notebook.name,
    coverId: notebook.coverId,
    templateId: notebook.templateId,
    coverUrl: notebook.coverUrl,
    updatedAt: notebook.updatedAt,
  };
}

async function readResponse(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function responseMessage(value: unknown, fallback: string) {
  return isRecord(value) && typeof value.message === "string"
    ? value.message
    : fallback;
}

function NotebookCard({
  notebook,
  onRename,
  onDelete,
}: {
  notebook: NotebookShelfItem;
  onRename: (notebook: NotebookShelfItem) => void;
  onDelete: (notebook: NotebookShelfItem) => void;
}) {
  const template = NOTEBOOK_TEMPLATES.find(
    (item) => item.id === notebook.templateId,
  );
  const coverClass = isNotebookCoverId(notebook.coverId)
    ? notebook.coverId
    : "sage";
  const updatedDate = new Date(notebook.updatedAt).toISOString().slice(0, 10);

  return (
    <article className="notebook-card">
      <div className={`notebook-card-cover notebook-cover--${coverClass}`}>
        {notebook.coverUrl && (
          <Image
            className="notebook-card-cover-image"
            src={notebook.coverUrl}
            alt=""
            fill
            unoptimized
            sizes="(max-width: 700px) 90vw, (max-width: 1100px) 42vw, 260px"
          />
        )}
        <Link
          className="notebook-card-open-link"
          href={`/notebooks/${notebook.id}`}
          aria-label={`Open ${notebook.name}`}
        />
        <div className="notebook-card-cover-top">
          <span className="notebook-card-template">
            <FileText size={12} aria-hidden="true" />
            {template?.name ?? "Blank"}
          </span>
          <DropdownMenu>
            <DropdownMenuTrigger
              className="notebook-card-menu-trigger"
              aria-label={`Options for ${notebook.name}`}
            >
              <MoreHorizontal size={17} aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent
              className="notebook-card-menu"
              align="end"
              sideOffset={7}
            >
              <DropdownMenuItem onClick={() => onRename(notebook)}>
                <Pencil size={15} aria-hidden="true" />
                Rename
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => onDelete(notebook)}
              >
                <Trash2 size={15} aria-hidden="true" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className="notebook-card-cover-title">
          <Sparkles size={14} aria-hidden="true" />
          <h3>{notebook.name}</h3>
        </div>
      </div>
      <div className="notebook-card-meta">
        <span>Updated {updatedDate}</span>
        <ArrowUpRight size={15} aria-hidden="true" />
      </div>
    </article>
  );
}

export function NotebookWorkspace({
  user,
  initialNotebooks,
}: NotebookWorkspaceProps) {
  const router = useRouter();
  const [notebooks, setNotebooks] = useState(initialNotebooks);
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingNotebook, setEditingNotebook] =
    useState<NotebookShelfItem | null>(null);
  const [deletingNotebook, setDeletingNotebook] =
    useState<NotebookShelfItem | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [upgradeOpen, setUpgradeOpen] = useState(false);

  const filteredNotebooks = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    return query
      ? notebooks.filter((notebook) =>
          notebook.name.toLocaleLowerCase().includes(query),
        )
      : notebooks;
  }, [notebooks, search]);

  const firstName = user.name?.trim().split(/\s+/)[0];
  const initials = (user.name?.trim() || user.email)
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  function openCreateDialog() {
    setEditingNotebook(null);
    setStatusMessage("");
    setDialogOpen(true);
  }

  function openRenameDialog(notebook: NotebookShelfItem) {
    setEditingNotebook(notebook);
    setStatusMessage("");
    setDialogOpen(true);
  }

  async function saveNotebook(values: NotebookFormValues) {
    let response: Response;
    if (editingNotebook) {
      response = await fetch(`/api/notebooks/${editingNotebook.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ name: values.name }),
      });
    } else {
      const body = new FormData();
      body.set("name", values.name);
      body.set("coverId", values.coverId);
      body.set("templateId", values.templateId);
      if (values.coverFile) {
        body.set("cover", values.coverFile);
      }
      response = await fetch("/api/notebooks", {
        method: "POST",
        body,
      });
    }

    const result = await readResponse(response);
    if (!response.ok) {
      if (
        !editingNotebook &&
        isRecord(result) &&
        result.code === "notebook_limit_reached"
      ) {
        setDialogOpen(false);
        setUpgradeOpen(true);
        return;
      }
      throw new Error(
        responseMessage(result, "We couldn't save your notebook. Please try again."),
      );
    }
    const notebook = parseNotebookResponse(result);
    if (!notebook) {
      throw new Error("The server returned an invalid notebook response.");
    }

    setNotebooks((current) =>
      editingNotebook
        ? current.map((item) => (item.id === notebook.id ? notebook : item))
        : [notebook, ...current],
    );
    setDialogOpen(false);
    setEditingNotebook(null);
    if (!editingNotebook) {
      router.push(`/notebooks/${notebook.id}`);
    } else {
      setStatusMessage("Notebook renamed.");
      router.refresh();
    }
  }

  async function deleteNotebook() {
    if (!deletingNotebook) {
      return;
    }
    setDeleting(true);
    setDeleteError("");
    try {
      const response = await fetch(`/api/notebooks/${deletingNotebook.id}`, {
        method: "DELETE",
      });
      const result = await readResponse(response);
      if (!response.ok) {
        throw new Error(
          responseMessage(result, "We couldn't delete this notebook. Please try again."),
        );
      }
      setNotebooks((current) =>
        current.filter((item) => item.id !== deletingNotebook.id),
      );
      setDeletingNotebook(null);
      setStatusMessage(
        isRecord(result) && typeof result.warning === "string"
          ? result.warning
          : "Notebook deleted.",
      );
      router.refresh();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "We couldn't delete this notebook. Please try again.",
      );
    } finally {
      setDeleting(false);
    }
  }

  return (
    <main className="notebook-home">
      <header className="notebook-home-header">
        <Link className="auth-brand" href="/" aria-label="Folio home">
          <span className="auth-brand-mark">
            <Sparkles size={18} strokeWidth={2.2} aria-hidden="true" />
          </span>
          <span>folio<span className="auth-brand-period">.</span></span>
        </Link>
        <div className="notebook-header-actions">
          <label className="notebook-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">Search notebooks</span>
            <input
              type="search"
              placeholder="Search notebooks..."
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <kbd aria-hidden="true">⌘ K</kbd>
          </label>
          <button
            className="notebook-create-button"
            type="button"
            aria-label="Create notebook"
            onClick={openCreateDialog}
          >
            <Plus size={17} strokeWidth={2.2} aria-hidden="true" />
            <span>Create notebook</span>
          </button>
          <details className="notebook-user-menu">
            <summary aria-label="Open account menu">
              <span className="notebook-avatar" aria-hidden="true">{initials}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div className="notebook-user-popover">
              <div className="notebook-user-summary">
                <span className="notebook-avatar notebook-avatar-large" aria-hidden="true">
                  {initials}
                </span>
                <span className="notebook-user-details">
                  <strong>{user.name || "Your account"}</strong>
                  <span>{user.email}</span>
                </span>
              </div>
              <div className="notebook-menu-divider" />
              <Link className="notebook-menu-item" href="/settings">
                <Settings size={16} aria-hidden="true" />
                <span>Settings</span>
              </Link>
              <Link className="notebook-menu-item" href="/pricing">
                <CreditCard size={16} aria-hidden="true" />
                <span>Pricing &amp; Billing</span>
                <ArrowUpRight className="notebook-menu-trailing" size={14} aria-hidden="true" />
              </Link>
              <button className="notebook-menu-item" type="button">
                <Sparkles size={16} aria-hidden="true" />
                <span>What&apos;s New</span>
              </button>
              <div className="notebook-menu-divider" />
              <div className="notebook-menu-signout">
                <LogOut size={16} aria-hidden="true" />
                <SignOutButton />
              </div>
            </div>
          </details>
        </div>
      </header>

      <div className="notebook-content">
        <section className="notebook-welcome" aria-labelledby="notebook-greeting">
          <span className="notebook-eyebrow">YOUR SPACE, YOUR PACE</span>
          <h1 id="notebook-greeting">
            Welcome back{firstName ? `, ${firstName}` : ""}
            <span className="notebook-greeting-period">.</span>
          </h1>
          <p>A little space for everything on your mind.</p>
        </section>

        <section className="notebook-shelf" aria-labelledby="notebook-shelf-title">
          <div className="notebook-shelf-heading">
            <div>
              <span className="notebook-eyebrow">
                {notebooks.length > 0
                  ? "PICK UP WHERE YOU LEFT OFF"
                  : "MAKE SPACE FOR YOUR NEXT IDEA"}
              </span>
              <h2 id="notebook-shelf-title">Your notebooks</h2>
            </div>
            <span className="notebook-count">
              {notebooks.length} {notebooks.length === 1 ? "notebook" : "notebooks"}
            </span>
          </div>

          {statusMessage && (
            <p className="notebook-status-message" role="status">
              <Check size={15} aria-hidden="true" />
              {statusMessage}
            </p>
          )}

          {notebooks.length === 0 ? (
            <div className="notebook-empty-state">
              <span className="notebook-empty-state-icon">
                <Sparkles size={22} strokeWidth={1.7} aria-hidden="true" />
              </span>
              <div className="notebook-empty-state-content">
                <h3>Your shelf is a fresh page.</h3>
                <p>Create your first notebook and give your ideas a place to grow.</p>
                <button
                  className="notebook-empty-create"
                  type="button"
                  onClick={openCreateDialog}
                >
                  <Plus size={16} aria-hidden="true" />
                  Create your first notebook
                </button>
              </div>
            </div>
          ) : filteredNotebooks.length > 0 ? (
            <div className="notebook-grid">
              {filteredNotebooks.map((notebook) => (
                <NotebookCard
                  key={notebook.id}
                  notebook={notebook}
                  onRename={openRenameDialog}
                  onDelete={(item) => {
                    setDeleteError("");
                    setDeletingNotebook(item);
                  }}
                />
              ))}
              <button
                className="notebook-new-card"
                type="button"
                onClick={openCreateDialog}
              >
                <span className="notebook-new-icon"><Plus size={21} aria-hidden="true" /></span>
                <strong>Start a new notebook</strong>
                <span>Give your next idea a home.</span>
              </button>
            </div>
          ) : (
            <div className="notebook-search-empty">
              <Search size={19} aria-hidden="true" />
              <p>No notebooks match “{search}”.</p>
              <button type="button" onClick={() => setSearch("")}>Clear search</button>
            </div>
          )}
        </section>
        <footer className="notebook-footer">
          <span><Sparkles size={14} aria-hidden="true" /> A thoughtful place to think.</span>
          <span>Made for your next big idea</span>
        </footer>
      </div>

      <NotebookDialog
        open={dialogOpen}
        notebook={editingNotebook}
        onOpenChange={(open) => {
          setDialogOpen(open);
          if (!open) {
            setEditingNotebook(null);
          }
        }}
        onSave={saveNotebook}
      />

      <UpgradeDialog
        open={upgradeOpen}
        onOpenChange={setUpgradeOpen}
        reason="notebooks"
      />

      <Dialog
        open={deletingNotebook !== null}
        onOpenChange={(open) => {
          if (!open && !deleting) {
            setDeletingNotebook(null);
            setDeleteError("");
          }
        }}
      >
        <DialogContent
          className="notebook-delete-dialog"
          showCloseButton={false}
          aria-describedby="notebook-delete-description"
        >
          <div className="notebook-delete-content">
            <span className="notebook-delete-icon"><Trash2 size={19} aria-hidden="true" /></span>
            <div>
              <DialogTitle className="notebook-delete-title">Delete notebook?</DialogTitle>
              <DialogDescription
                id="notebook-delete-description"
                className="notebook-delete-description"
              >
                {deletingNotebook
                  ? `“${deletingNotebook.name}” and its uploaded cover will be permanently deleted.`
                  : "This notebook will be permanently deleted."}
              </DialogDescription>
            </div>
          </div>
          {deleteError && <p className="notebook-dialog-error" role="alert">{deleteError}</p>}
          <div className="notebook-delete-actions">
            <button
              className="notebook-dialog-cancel"
              type="button"
              disabled={deleting}
              onClick={() => setDeletingNotebook(null)}
            >
              Cancel
            </button>
            <button
              className="notebook-delete-confirm"
              type="button"
              disabled={deleting}
              onClick={deleteNotebook}
            >
              {deleting ? "Deleting..." : "Delete notebook"}
            </button>
          </div>
        </DialogContent>
      </Dialog>
    </main>
  );
}
