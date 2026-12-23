export const NOTEBOOK_COVERS = [
  { id: "sage", label: "Sage" },
  { id: "ocean", label: "Ocean" },
  { id: "terracotta", label: "Terracotta" },
  { id: "lavender", label: "Lavender" },
  { id: "midnight", label: "Midnight" },
  { id: "sunrise", label: "Sunrise" },
  { id: "fern", label: "Fern" },
  { id: "sand", label: "Sand" },
] as const;

export type NotebookCoverId = (typeof NOTEBOOK_COVERS)[number]["id"];

export const NOTEBOOK_TEMPLATE_CATEGORIES = [
  "Basic",
  "Planners",
  "Creators",
  "Learning",
  "Developers",
] as const;

export type NotebookTemplateCategory =
  (typeof NOTEBOOK_TEMPLATE_CATEGORIES)[number];

export const NOTEBOOK_TEMPLATES = [
  { id: "blank", name: "Blank", category: "Basic", description: "A clean page to begin anywhere." },
  { id: "lined", name: "Lined", category: "Basic", description: "Classic ruled lines for everyday notes." },
  { id: "grid", name: "Grid", category: "Basic", description: "A flexible grid for sketches and lists." },
  { id: "dotted", name: "Dotted", category: "Basic", description: "A subtle dot grid for freeform notes." },
  { id: "daily-planner", name: "Daily planner", category: "Planners", description: "Plan the day, one priority at a time." },
  { id: "weekly-planner", name: "Weekly planner", category: "Planners", description: "See your week and make room for what matters." },
  { id: "monthly-planner", name: "Monthly planner", category: "Planners", description: "A month at a glance with space for goals." },
  { id: "content-planning", name: "Content planning", category: "Creators", description: "Shape a content idea from draft to publish." },
  { id: "brainstorming", name: "Brainstorming", category: "Creators", description: "Capture sparks and connect the dots." },
  { id: "idea-journal", name: "Idea journal", category: "Creators", description: "Keep curious thoughts close at hand." },
  { id: "study-notes", name: "Study notes", category: "Learning", description: "Organize concepts, summaries, and questions." },
  { id: "cornell-notes", name: "Cornell notes", category: "Learning", description: "A structured page for active recall." },
  { id: "research", name: "Research", category: "Learning", description: "Collect sources, findings, and next steps." },
  { id: "project-planning", name: "Project planning", category: "Developers", description: "Break a project into clear milestones." },
  { id: "technical-notes", name: "Technical notes", category: "Developers", description: "Document systems, snippets, and decisions." },
] as const satisfies readonly {
  id: string;
  name: string;
  category: NotebookTemplateCategory;
  description: string;
}[];

export type NotebookTemplateId = (typeof NOTEBOOK_TEMPLATES)[number]["id"];

export type NotebookShelfItem = {
  id: number;
  name: string;
  coverId: NotebookCoverId;
  templateId: NotebookTemplateId;
  coverUrl: string | null;
  updatedAt: string;
};

export function isNotebookCoverId(value: unknown): value is NotebookCoverId {
  return NOTEBOOK_COVERS.some((cover) => cover.id === value);
}

export function isNotebookTemplateId(
  value: unknown,
): value is NotebookTemplateId {
  return NOTEBOOK_TEMPLATES.some((template) => template.id === value);
}
