import "server-only";

import { eq } from "drizzle-orm";
import { db, notebookShares, notebooks, users } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";

const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{40,60}$/;

export async function getNotebookShareAccess(token: string) {
  if (!SHARE_TOKEN_PATTERN.test(token)) {
    return null;
  }

  const [share] = await db
    .select()
    .from(notebookShares)
    .where(eq(notebookShares.token, token))
    .limit(1);
  if (!share) {
    return null;
  }

  if (share.email) {
    const owner = await getNotebookOwner();
    if (!owner) {
      return { error: "Sign in with the invited email address to open this notebook.", status: 401 } as const;
    }
    const [user] = await db
      .select({ email: users.email })
      .from(users)
      .where(eq(users.id, owner.id))
      .limit(1);
    if (user?.email.toLowerCase() !== share.email.toLowerCase()) {
      return { error: "This invitation was sent to a different email address.", status: 403 } as const;
    }
  }

  const [notebook] = await db
    .select({
      id: notebooks.id,
      userId: notebooks.userId,
      name: notebooks.name,
      templateId: notebooks.templateId,
    })
    .from(notebooks)
    .where(eq(notebooks.id, share.notebookId))
    .limit(1);
  if (!notebook) {
    return null;
  }

  return { share, notebook } as const;
}
