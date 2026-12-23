import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getNotebookShareAccess } from "@/lib/notebook-shares";
import {
  isSupportedNotebookAsset,
  uploadNotebookAsset,
} from "@/lib/notebook-storage";

export const runtime = "nodejs";

const MAX_REQUEST_SIZE = 15 * 1024 * 1024 + 128 * 1024;

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function getNotebook(id: string, request: Request) {
  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    return null;
  }
  const shareToken = request.headers.get("x-notebook-share");
  if (shareToken) {
    const access = await getNotebookShareAccess(shareToken);
    if (!access || "error" in access || access.notebook.id !== notebookId || access.share.permission !== "edit") {
      return null;
    }
    return { notebookId, ownerId: access.notebook.userId };
  }

  const owner = await getNotebookOwner();
  if (!owner) {
    return null;
  }
  const [notebook] = await db.select({ id: notebooks.id })
    .from(notebooks)
    .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
    .limit(1);
  return notebook ? { notebookId, ownerId: owner.id } : null;
}

export async function POST(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await getNotebook(id, request);
    if (!access) {
      return NextResponse.json({ message: "Notebook not found." }, { status: 404 });
    }
    if (Number(request.headers.get("content-length")) > MAX_REQUEST_SIZE) {
      return NextResponse.json({ message: "Files must be 15 MB or smaller." }, { status: 413 });
    }

    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return NextResponse.json({ message: "Choose a file to upload." }, { status: 400 });
    }
    const file = form.get("file");
    if (!(file instanceof File) || !isSupportedNotebookAsset(file)) {
      return NextResponse.json({ message: "Choose a file between 1 byte and 15 MB." }, { status: 400 });
    }
    const assetId = randomUUID();
    await uploadNotebookAsset(access.ownerId, access.notebookId, assetId, file);
    return NextResponse.json({
      asset: {
        id: assetId,
        name: file.name.slice(0, 255),
        contentType: file.type || "application/octet-stream",
        size: file.size,
        url: `/api/notebooks/${access.notebookId}/assets/${assetId}`,
      },
    }, { status: 201 });
  } catch (error) {
    console.error("Notebook asset upload failed.", error);
    return NextResponse.json({ message: "We couldn't upload this file. Check storage configuration and try again." }, { status: 500 });
  }
}

