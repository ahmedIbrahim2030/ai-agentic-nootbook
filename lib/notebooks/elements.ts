import { z } from "zod";

export const AI_ELEMENT_KINDS = [
  "text",
  "sticky",
  "list",
  "ordered-list",
  "table",
  "code",
  "equation",
] as const;

const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);

export const addElementToolSchema = z.object({
  pageId: z.string().uuid().optional(),
  kind: z.enum(AI_ELEMENT_KINDS),
  text: z.string().max(8000).optional(),
  title: z.string().max(160).optional(),
  language: z.string().max(40).optional(),
  cells: z.array(z.string().max(500)).max(60).optional(),
  rows: z.number().int().min(1).max(12).optional(),
  columns: z.number().int().min(1).max(6).optional(),
  color: colorSchema.optional(),
}).strict();

export const updateElementToolSchema = z.object({
  elementId: z.string().uuid(),
  text: z.string().max(8000).optional(),
  title: z.string().max(160).optional(),
  language: z.string().max(40).optional(),
  cells: z.array(z.string().max(500)).max(60).optional(),
  rows: z.number().int().min(1).max(12).optional(),
  columns: z.number().int().min(1).max(6).optional(),
  color: colorSchema.optional(),
}).strict().refine(
  ({ elementId: _elementId, ...changes }) =>
    Object.values(changes).some((value) => value !== undefined),
  "Provide at least one element change.",
);

export const createPageToolSchema = z.object({
  templateId: z.string().max(80).optional(),
  title: z.string().max(160).optional(),
}).strict();

export type AddElementToolInput = z.infer<typeof addElementToolSchema>;
export type UpdateElementToolInput = z.infer<typeof updateElementToolSchema>;
export type CreatePageToolInput = z.infer<typeof createPageToolSchema>;

export type AgentAction =
  | { type: "add_element"; input: AddElementToolInput; elementId: string }
  | { type: "update_element"; input: UpdateElementToolInput }
  | { type: "create_page"; input: CreatePageToolInput; pageId: string };

export type AgentMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

export type AgentPreviewAction =
  | {
      type: "add_element";
      pageId: string;
      element: import("@/lib/notebook-elements").NotebookElement;
    }
  | {
      type: "update_element";
      elementId: string;
      data: import("@/lib/notebook-elements").NotebookElementData;
    }
  | {
      type: "create_page";
      page: import("@/lib/notebook-elements").NotebookPageDocument;
    };
