import "server-only";

import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { db, users } from "@/db";
import { getCurrentUser, SESSION_COOKIE } from "@/lib/auth";

export async function getNotebookOwner() {
  const cookieStore = await cookies();
  const authUser = await getCurrentUser(
    cookieStore.get(SESSION_COOKIE)?.value,
  );
  if (!authUser) {
    return null;
  }

  const [owner] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.authId, authUser.id))
    .limit(1);

  return owner ?? null;
}
