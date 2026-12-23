import { and, asc, eq, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { notFound, redirect } from "next/navigation";
import { NotebookEditor } from "@/components/notebooks/notebook-editor";
import { db, notebookPageElements, notebookPages, notebooks } from "@/db";
import { isNotebookElementKind } from "@/lib/notebook-elements";
import { getNotebookOwner } from "@/lib/notebook-auth";
import {
  isNotebookTemplateId,
  type NotebookTemplateId,
} from "@/lib/notebook-options";

type NotebookPageProps = {
  params: Promise<{ id: string }>;
};

export default async function NotebookPage({ params }: NotebookPageProps) {
  const { id } = await params;
  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    notFound();
  }

  const owner = await getNotebookOwner();
  if (!owner) {
    redirect("/sign-in");
  }

  const [notebook] = await db
    .select({
      id: notebooks.id,
      name: notebooks.name,
      templateId: notebooks.templateId,
    })
    .from(notebooks)
    .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
    .limit(1);

  if (!notebook) {
    notFound();
  }

  const templateId: NotebookTemplateId = isNotebookTemplateId(notebook.templateId)
    ? notebook.templateId
    : "blank";
  let pages = await db
    .select()
    .from(notebookPages)
    .where(eq(notebookPages.notebookId, notebook.id))
    .orderBy(asc(notebookPages.position));

  if (!pages.length) {
    const [page] = await db.insert(notebookPages).values({
      id: randomUUID(),
      notebookId: notebook.id,
      position: 0,
      templateId,
    }).returning();
    pages = [page];
  }

  const pageIds = pages.map((page) => page.id);
  const elements = await db.select()
    .from(notebookPageElements)
    .where(inArray(notebookPageElements.pageId, pageIds));

  return (
    <NotebookEditor
      notebook={{
        id: notebook.id,
        name: notebook.name,
        templateId,
        pages: pages.map((page) => ({
          id: page.id,
          templateId: isNotebookTemplateId(page.templateId) ? page.templateId : "blank",
          elements: elements
            .filter((element) => element.pageId === page.id)
            .flatMap((element) => {
              const kind: string = element.kind;
              if (!isNotebookElementKind(kind)) return [];
              return [{
                id: element.id,
                kind,
                x: element.x,
                y: element.y,
                width: element.width,
                height: element.height,
                data: element.data,
              }];
            }),
        })),
      }}
    />
  );
}
