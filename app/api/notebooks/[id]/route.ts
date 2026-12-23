import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { deleteNotebookCover } from "@/lib/notebook-storage";

export const runtime = "nodejs";

const MAX_NOTEBOOK_NAME_LENGTH = 80;

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function getOwnerAndId(id: string) {
  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    return { response: NextResponse.json({ message: "Notebook not found." }, { status: 404 }) };
  }

  const owner = await getNotebookOwner();
  if (!owner) {
    return { response: NextResponse.json({ message: "Sign in to manage notebooks." }, { status: 401 }) };
  }
  return { owner, notebookId };
}

export async function PATCH(request: Request, { params }: RouteContext) {
  let id: string;
  try {
    ({ id } = await params);
  } catch {
    return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  }

  let access: Awaited<ReturnType<typeof getOwnerAndId>>;
  try {
    access = await getOwnerAndId(id);
  } catch (error) {
    console.error("Notebook owner lookup failed.", error);
    return NextResponse.json(
      { message: "We couldn't verify your account. Please try again." },
      { status: 500 },
    );
  }
  if ("response" in access) {
    return access.response;
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid notebook details." }, { status: 400 });
  }
  const rawName =
    body && typeof body === "object" && "name" in body ? body.name : undefined;
  const name = typeof rawName === "string" ? rawName.trim() : "";
  if (!name || name.length > MAX_NOTEBOOK_NAME_LENGTH) {
    return NextResponse.json(
      { message: "Notebook names must be between 1 and 80 characters." },
      { status: 400 },
    );
  }

  try {
    const [notebook] = await db
      .update(notebooks)
      .set({ name, updatedAt: new Date() })
      .where(
        and(
          eq(notebooks.id, access.notebookId),
          eq(notebooks.userId, access.owner.id),
        ),
      )
      .returning({
        id: notebooks.id,
        name: notebooks.name,
        coverId: notebooks.coverId,
        coverKey: notebooks.coverKey,
        templateId: notebooks.templateId,
        updatedAt: notebooks.updatedAt,
      });

    if (!notebook) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }
    return NextResponse.json({
      notebook: {
        id: notebook.id,
        name: notebook.name,
        coverId: notebook.coverId,
        templateId: notebook.templateId,
        coverUrl: notebook.coverKey ? `/api/notebooks/${notebook.id}/cover` : null,
        updatedAt: notebook.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Notebook rename failed.", error);
    return NextResponse.json(
      { message: "We couldn't rename this notebook. Please try again." },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  let id: string;
  try {
    ({ id } = await params);
  } catch {
    return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
  }

  let access: Awaited<ReturnType<typeof getOwnerAndId>>;
  try {
    access = await getOwnerAndId(id);
  } catch (error) {
    console.error("Notebook owner lookup failed.", error);
    return NextResponse.json(
      { message: "We couldn't verify your account. Please try again." },
      { status: 500 },
    );
  }
  if ("response" in access) {
    return access.response;
  }

  try {
    const [notebook] = await db
      .delete(notebooks)
      .where(
        and(
          eq(notebooks.id, access.notebookId),
          eq(notebooks.userId, access.owner.id),
        ),
      )
      .returning({ id: notebooks.id, coverKey: notebooks.coverKey });

    if (!notebook) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }

    if (notebook.coverKey) {
      try {
        await deleteNotebookCover(notebook.coverKey);
      } catch (error) {
        console.error("Notebook was deleted but its cover cleanup failed.", error);
        return NextResponse.json({
          deleted: true,
          warning: "Notebook deleted, but its uploaded cover could not be removed.",
        });
      }
    }

    return NextResponse.json({ deleted: true });
  } catch (error) {
    console.error("Notebook deletion failed.", error);
    return NextResponse.json(
      { message: "We couldn't delete this notebook. Please try again." },
      { status: 500 },
    );
  }
}
