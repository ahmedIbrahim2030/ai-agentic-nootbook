import type { NotebookTemplateId } from "@/lib/notebook-options";

export const NOTEBOOK_ELEMENT_KINDS = [
  "text",
  "sticky",
  "rectangle",
  "ellipse",
  "line",
  "arrow",
  "stroke",
  "image",
  "file",
  "table",
  "link",
  "code",
  "equation",
  "list",
  "ordered-list",
  "checklist",
] as const;

export type NotebookElementKind = (typeof NOTEBOOK_ELEMENT_KINDS)[number];

export function isNotebookElementKind(value: string): value is NotebookElementKind {
  return NOTEBOOK_ELEMENT_KINDS.some((kind) => kind === value);
}

export type NotebookElementData = Record<string, unknown> & {
  text?: string;
  color?: string;
  url?: string;
  title?: string;
  assetId?: string;
  fileName?: string;
  contentType?: string;
};

export type NotebookElement = {
  id: string;
  kind: NotebookElementKind;
  x: number;
  y: number;
  width: number;
  height: number;
  data: NotebookElementData;
};

export type NotebookPageDocument = {
  id: string;
  templateId: NotebookTemplateId;
  elements: NotebookElement[];
};
