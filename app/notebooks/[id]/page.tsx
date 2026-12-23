import { and, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { NotebookEditor } from "@/components/notebooks/notebook-editor";
import { db, notebooks } from "@/db";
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

  return (
    <NotebookEditor
      notebook={{
        id: notebook.id,
        name: notebook.name,
        templateId,
      }}
    />
  );
}
