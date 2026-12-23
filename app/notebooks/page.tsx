import { desc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { NotebookWorkspace } from "@/components/notebooks/notebook-workspace";
import { db, notebooks, users } from "@/db";
import { getCurrentUser, saveUser, SESSION_COOKIE } from "@/lib/auth";
import {
  isNotebookCoverId,
  isNotebookTemplateId,
  type NotebookShelfItem,
} from "@/lib/notebook-options";

export default async function NotebooksPage() {
  const cookieStore = await cookies();
  const user = await getCurrentUser(cookieStore.get(SESSION_COOKIE)?.value);
  if (!user) {
    redirect("/sign-in");
  }

  let [owner] = await db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(eq(users.authId, user.id))
    .limit(1);
  if (!owner) {
    await saveUser(user);
    [owner] = await db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(eq(users.authId, user.id))
      .limit(1);
  }

  let initialNotebooks: NotebookShelfItem[] = [];
  if (owner) {
    const rows = await db
      .select({
        id: notebooks.id,
        name: notebooks.name,
        coverId: notebooks.coverId,
        coverKey: notebooks.coverKey,
        templateId: notebooks.templateId,
        updatedAt: notebooks.updatedAt,
      })
      .from(notebooks)
      .where(eq(notebooks.userId, owner.id))
      .orderBy(desc(notebooks.updatedAt));

    initialNotebooks = rows.map((notebook) => ({
      id: notebook.id,
      name: notebook.name,
      coverId: isNotebookCoverId(notebook.coverId) ? notebook.coverId : "sage",
      templateId: isNotebookTemplateId(notebook.templateId)
        ? notebook.templateId
        : "blank",
      coverUrl: notebook.coverKey
        ? `/api/notebooks/${notebook.id}/cover`
        : null,
      updatedAt: notebook.updatedAt.toISOString(),
    }));
  }

  return (
    <NotebookWorkspace
      user={{ name: owner?.displayName ?? user.name, email: user.email }}
      initialNotebooks={initialNotebooks}
    />
  );
}
