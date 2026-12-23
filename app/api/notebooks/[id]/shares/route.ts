import { randomBytes } from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebookShares, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function getOwnedNotebook(id: string) {
  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    return null;
  }
  const owner = await getNotebookOwner();
  if (!owner) {
    return null;
  }
  const [notebook] = await db
    .select({ id: notebooks.id })
    .from(notebooks)
    .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
    .limit(1);
  return notebook ?? null;
}

function isPermission(value: unknown): value is "read" | "edit" {
  return value === "read" || value === "edit";
}

export async function GET(_request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const notebook = await getOwnedNotebook(id);
    if (!notebook) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }
    const shares = await db
      .select({
        id: notebookShares.id,
        email: notebookShares.email,
        permission: notebookShares.permission,
        token: notebookShares.token,
        createdAt: notebookShares.createdAt,
      })
      .from(notebookShares)
      .where(eq(notebookShares.notebookId, notebook.id))
      .orderBy(desc(notebookShares.createdAt));
    return NextResponse.json({ shares });
  } catch (error) {
    console.error("Notebook shares could not be loaded.", error);
    return NextResponse.json({ message: "We couldn't load sharing settings." }, { status: 500 });
  }
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const notebook = await getOwnedNotebook(id);
    if (!notebook) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid sharing settings." }, { status: 400 });
    }
    if (!body || typeof body !== "object" || !("permission" in body) || !isPermission(body.permission)) {
      return NextResponse.json({ message: "Choose read-only or editable access." }, { status: 400 });
    }
    if ("email" in body && body.email !== null && typeof body.email !== "string") {
      return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
    }

    const rawEmail = "email" in body && typeof body.email === "string" ? body.email.trim() : "";
    const email = rawEmail.toLowerCase();
    if (email && (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return NextResponse.json({ message: "Enter a valid email address." }, { status: 400 });
    }

    const match = email
      ? and(eq(notebookShares.notebookId, notebook.id), eq(notebookShares.email, email))
      : and(eq(notebookShares.notebookId, notebook.id), isNull(notebookShares.email));
    const [existing] = await db.select({ id: notebookShares.id })
      .from(notebookShares)
      .where(match)
      .limit(1);

    const [share] = existing
      ? await db.update(notebookShares)
          .set({ permission: body.permission })
          .where(eq(notebookShares.id, existing.id))
          .returning()
      : await db.insert(notebookShares)
          .values({
            notebookId: notebook.id,
            token: randomBytes(32).toString("base64url"),
            email: email || null,
            permission: body.permission,
          })
          .returning();

    return NextResponse.json({
      share: {
        id: share.id,
        email: share.email,
        permission: share.permission,
        token: share.token,
        createdAt: share.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Notebook share could not be saved.", error);
    return NextResponse.json({ message: "We couldn't update sharing settings." }, { status: 500 });
  }
}
