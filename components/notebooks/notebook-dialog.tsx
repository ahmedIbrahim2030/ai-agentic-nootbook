"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Check,
  ImagePlus,
  LoaderCircle,
  Plus,
  Sparkles,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  NOTEBOOK_COVERS,
  NOTEBOOK_TEMPLATES,
  NOTEBOOK_TEMPLATE_CATEGORIES,
  type NotebookCoverId,
  type NotebookShelfItem,
  type NotebookTemplateCategory,
  type NotebookTemplateId,
} from "@/lib/notebook-options";

const MAX_COVER_SIZE = 5 * 1024 * 1024;
const ACCEPTED_COVER_TYPES = ["image/jpeg", "image/png", "image/webp"];

export type NotebookFormValues = {
  name: string;
  coverId: NotebookCoverId;
  templateId: NotebookTemplateId;
  coverFile: File | null;
};

type NotebookDialogProps = {
  open: boolean;
  notebook: NotebookShelfItem | null;
  onOpenChange: (open: boolean) => void;
  onSave: (values: NotebookFormValues) => Promise<void>;
};

function TemplatePreview({
  templateId,
  category,
}: {
  templateId: NotebookTemplateId;
  category: NotebookTemplateCategory;
}) {
  return (
    <span
      className="notebook-template-preview"
      data-template={templateId}
      data-category={category}
      aria-hidden="true"
    >
      <span className="notebook-template-preview-heading" />
      <span className="notebook-template-preview-lines">
        <i />
        <i />
        <i />
        <i />
      </span>
      {category === "Planners" && (
        <span className="notebook-template-preview-blocks">
          <i />
          <i />
          <i />
        </span>
      )}
      {category === "Creators" && (
        <span className="notebook-template-preview-bubble">
          <Sparkles size={12} />
        </span>
      )}
      {category === "Developers" && (
        <span className="notebook-template-preview-code">{"{ }"}</span>
      )}
    </span>
  );
}

export function NotebookDialog({
  open,
  notebook,
  onOpenChange,
  onSave,
}: NotebookDialogProps) {
  const [name, setName] = useState("");
  const [coverId, setCoverId] = useState<NotebookCoverId>("sage");
  const [templateId, setTemplateId] = useState<NotebookTemplateId>("blank");
  const [category, setCategory] = useState<NotebookTemplateCategory>("Basic");
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [coverPreview, setCoverPreview] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const isRenaming = notebook !== null;

  useEffect(() => {
    if (!open) {
      return;
    }

    setName(notebook?.name ?? "");
    setCoverId(notebook?.coverId ?? "sage");
    setTemplateId(notebook?.templateId ?? "blank");
    const activeTemplate = NOTEBOOK_TEMPLATES.find(
      (template) => template.id === notebook?.templateId,
    );
    setCategory(activeTemplate?.category ?? "Basic");
    setCoverFile(null);
    setError("");
  }, [open, notebook]);

  useEffect(() => {
    if (!coverFile) {
      setCoverPreview("");
      return;
    }

    const previewUrl = URL.createObjectURL(coverFile);
    setCoverPreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [coverFile]);

  function chooseCategory(nextCategory: NotebookTemplateCategory) {
    setCategory(nextCategory);
    const firstTemplate = NOTEBOOK_TEMPLATES.find(
      (template) => template.category === nextCategory,
    );
    if (firstTemplate) {
      setTemplateId(firstTemplate.id);
    }
  }

  function chooseCover(file: File | null) {
    if (!file) {
      return;
    }
    if (!ACCEPTED_COVER_TYPES.includes(file.type)) {
      setCoverFile(null);
      setError("Choose a PNG, JPEG, or WebP image.");
      return;
    }
    if (file.size === 0 || file.size > MAX_COVER_SIZE) {
      setCoverFile(null);
      setError("Cover images must be 5 MB or smaller.");
      return;
    }
    setError("");
    setCoverFile(file);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) {
      setError("Give your notebook a name to continue.");
      return;
    }
    if (trimmedName.length > 80) {
      setError("Notebook names can be up to 80 characters.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      await onSave({
        name: trimmedName,
        coverId,
        templateId,
        coverFile,
      });
    } catch (saveError) {
      setError(
        saveError instanceof Error
          ? saveError.message
          : "We couldn't save your notebook. Please try again.",
      );
    } finally {
      setSaving(false);
    }
  }

  const visibleTemplates = NOTEBOOK_TEMPLATES.filter(
    (template) => template.category === category,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="notebook-dialog-popup"
        showCloseButton={false}
        aria-describedby="notebook-dialog-description"
      >
        <form className="notebook-dialog-form" onSubmit={submit} aria-busy={saving}>
          <header className="notebook-dialog-header">
            <div className="notebook-dialog-heading">
              <span className="notebook-dialog-mark">
                <Sparkles size={16} aria-hidden="true" />
              </span>
              <div>
                <DialogTitle className="notebook-dialog-title">
                  {isRenaming ? "Rename notebook" : "Create a notebook"}
                </DialogTitle>
                <DialogDescription
                  id="notebook-dialog-description"
                  className="notebook-dialog-description"
                >
                  {isRenaming
                    ? "Choose a name that feels right."
                    : "Set up a space for your next idea."}
                </DialogDescription>
              </div>
            </div>
            <button
              className="notebook-dialog-close"
              type="button"
              onClick={() => onOpenChange(false)}
              aria-label="Close dialog"
              disabled={saving}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </header>

          {isRenaming ? (
            <div className="notebook-rename-body">
              <label className="notebook-dialog-label" htmlFor="rename-notebook">
                Notebook name
              </label>
              <input
                autoFocus
                id="rename-notebook"
                className="notebook-dialog-input"
                value={name}
                onChange={(event) => setName(event.target.value)}
                maxLength={80}
                required
              />
            </div>
          ) : (
            <div className="notebook-dialog-body">
              <section className="notebook-dialog-panel notebook-cover-panel">
                <div className="notebook-dialog-field">
                  <label className="notebook-dialog-label" htmlFor="notebook-name">
                    Notebook name
                  </label>
                  <input
                    autoFocus
                    id="notebook-name"
                    className="notebook-dialog-input"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    placeholder="e.g. Ideas worth keeping"
                    maxLength={80}
                    required
                  />
                </div>

                <div className="notebook-panel-heading">
                  <div>
                    <h3>Choose a cover</h3>
                    <p>Pick a color or add your own image.</p>
                  </div>
                  <button
                    className="notebook-upload-button"
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <ImagePlus size={15} aria-hidden="true" />
                    Upload
                  </button>
                  <input
                    ref={fileInputRef}
                    className="notebook-file-input"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(event) => {
                      chooseCover(event.target.files?.[0] ?? null);
                      event.currentTarget.value = "";
                    }}
                  />
                </div>

                <div
                  className="notebook-cover-grid"
                  role="group"
                  aria-label="Notebook covers"
                >
                  {coverFile && coverPreview && (
                    <button
                      className="notebook-cover-choice notebook-cover-choice-custom is-selected"
                      type="button"
                      aria-pressed="true"
                      onClick={() => fileInputRef.current?.click()}
                      title={coverFile.name}
                    >
                      <span className="notebook-cover-swatch">
                        <Image
                          src={coverPreview}
                          alt=""
                          fill
                          unoptimized
                          sizes="110px"
                          className="notebook-cover-swatch-image"
                        />
                      </span>
                      <span className="notebook-cover-choice-name">Your image</span>
                      <span className="notebook-cover-choice-check">
                        <Check size={12} aria-hidden="true" />
                      </span>
                    </button>
                  )}
                  {NOTEBOOK_COVERS.map((cover) => (
                    <button
                      className={`notebook-cover-choice${!coverFile && coverId === cover.id ? " is-selected" : ""}`}
                      key={cover.id}
                      type="button"
                      aria-pressed={!coverFile && coverId === cover.id}
                      onClick={() => {
                        setCoverId(cover.id);
                        setCoverFile(null);
                        setError("");
                      }}
                    >
                      <span
                        className={`notebook-cover-swatch notebook-cover--${cover.id}`}
                        aria-hidden="true"
                      />
                      <span className="notebook-cover-choice-name">{cover.label}</span>
                      {!coverFile && coverId === cover.id && (
                        <span className="notebook-cover-choice-check">
                          <Check size={12} aria-hidden="true" />
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                <p className="notebook-upload-hint">PNG, JPEG, or WebP · up to 5 MB</p>
              </section>

              <section className="notebook-dialog-panel notebook-template-panel">
                <div className="notebook-panel-heading">
                  <div>
                    <h3>Page template</h3>
                    <p>Choose the layout inside your notebook.</p>
                  </div>
                </div>
                <div className="notebook-template-tabs" role="tablist" aria-label="Template categories">
                  {NOTEBOOK_TEMPLATE_CATEGORIES.map((item) => (
                    <button
                      className="notebook-template-tab"
                      key={item}
                      type="button"
                      role="tab"
                      aria-selected={category === item}
                      onClick={() => chooseCategory(item)}
                    >
                      {item}
                    </button>
                  ))}
                </div>
                <div className="notebook-template-list" role="radiogroup" aria-label={`${category} templates`}>
                  {visibleTemplates.map((template) => (
                    <button
                      className={`notebook-template-choice${templateId === template.id ? " is-selected" : ""}`}
                      key={template.id}
                      type="button"
                      role="radio"
                      aria-checked={templateId === template.id}
                      onClick={() => setTemplateId(template.id)}
                    >
                      <TemplatePreview
                        templateId={template.id}
                        category={template.category}
                      />
                      <span className="notebook-template-copy">
                        <strong>{template.name}</strong>
                        <span>{template.description}</span>
                      </span>
                      <span className="notebook-template-check">
                        <Check size={12} aria-hidden="true" />
                      </span>
                    </button>
                  ))}
                </div>
              </section>
            </div>
          )}

          {error && <p className="notebook-dialog-error" role="alert">{error}</p>}

          <footer className="notebook-dialog-footer">
            <span className="notebook-dialog-footer-note">
              {isRenaming ? "Your pages and cover will stay just as they are." : "You can change your notebook anytime."}
            </span>
            <div className="notebook-dialog-footer-actions">
              <button
                className="notebook-dialog-cancel"
                type="button"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancel
              </button>
              <button
                className="notebook-dialog-submit"
                type="submit"
                disabled={saving || !name.trim()}
              >
                {saving ? (
                  <LoaderCircle className="notebook-spin" size={16} aria-hidden="true" />
                ) : isRenaming ? (
                  <Check size={16} aria-hidden="true" />
                ) : (
                  <Plus size={16} aria-hidden="true" />
                )}
                {saving
                  ? "Saving..."
                  : isRenaming
                    ? "Save changes"
                    : "Create notebook"}
              </button>
            </div>
          </footer>
        </form>
      </DialogContent>
    </Dialog>
  );
}
