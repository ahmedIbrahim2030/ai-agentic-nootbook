import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebookShares, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string; shareId: string }>;
};

export async function DELETE(_request: Request, { params }: RouteContext) {
  try {
    const { id, shareId } = await params;
    const notebookId = Number(id);
    const shareIdNumber = Number(shareId);
    if (
      !Number.isSafeInteger(notebookId) ||
      notebookId < 1 ||
      !Number.isSafeInteger(shareIdNumber) ||
      shareIdNumber < 1
    ) {
      return NextResponse.json({ message: "Share link not found." }, { status: 404 });
    }

    const owner = await getNotebookOwner();
    if (!owner) {
      return NextResponse.json({ message: "Sign in to manage notebook sharing." }, { status: 401 });
    }
    const [notebook] = await db.select({ id: notebooks.id })
      .from(notebooks)
      .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
      .limit(1);
    if (!notebook) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }

    const [share] = await db.delete(notebookShares)
      .where(and(eq(notebookShares.id, shareIdNumber), eq(notebookShares.notebookId, notebook.id)))
      .returning({ id: notebookShares.id });
    if (!share) {
      return NextResponse.json({ message: "Share link not found." }, { status: 404 });
    }
    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Notebook share could not be revoked.", error);
    return NextResponse.json({ message: "We couldn't revoke this share link." }, { status: 500 });
  }
}
