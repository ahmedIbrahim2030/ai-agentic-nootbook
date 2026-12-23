import { asc, eq, inArray } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { NotebookEditor } from "@/components/notebooks/notebook-editor";
import { db, notebookPageElements, notebookPages } from "@/db";
import { getNotebookShareAccess } from "@/lib/notebook-shares";
import { isNotebookElementKind } from "@/lib/notebook-elements";
import {
  isNotebookTemplateId,
  type NotebookTemplateId,
} from "@/lib/notebook-options";

type SharedNotebookPageProps = {
  params: Promise<{ token: string }>;
};

export default async function SharedNotebookPage({ params }: SharedNotebookPageProps) {
  const { token } = await params;
  const access = await getNotebookShareAccess(token);
  if (!access) {
    notFound();
  }
  if ("error" in access) {
    if (access.status === 401) {
      redirect("/sign-in");
    }
    notFound();
  }

  const templateId: NotebookTemplateId = isNotebookTemplateId(access.notebook.templateId)
    ? access.notebook.templateId
    : "blank";
  const pages = await db
    .select()
    .from(notebookPages)
    .where(eq(notebookPages.notebookId, access.notebook.id))
    .orderBy(asc(notebookPages.position));
  const pageIds = pages.map((page) => page.id);
  const elements = pageIds.length
    ? await db.select()
        .from(notebookPageElements)
        .where(inArray(notebookPageElements.pageId, pageIds))
    : [];

  return (
    <NotebookEditor
      notebook={{
        id: access.notebook.id,
        name: access.notebook.name,
        templateId,
        shareToken: token,
        readOnly: access.share.permission !== "edit",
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
