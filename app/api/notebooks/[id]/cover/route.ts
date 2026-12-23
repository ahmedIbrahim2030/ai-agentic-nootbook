import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getNotebookCoverObject } from "@/lib/notebook-storage";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, { params }: RouteContext) {
  let id: string;
  try {
    ({ id } = await params);
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    return new Response("Not found", { status: 404 });
  }

  try {
    const owner = await getNotebookOwner();
    if (!owner) {
      return new Response("Unauthorized", { status: 401 });
    }

    const [notebook] = await db
      .select({ coverKey: notebooks.coverKey })
      .from(notebooks)
      .where(
        and(
          eq(notebooks.id, notebookId),
          eq(notebooks.userId, owner.id),
        ),
      )
      .limit(1);

    if (!notebook?.coverKey) {
      return new Response("Not found", { status: 404 });
    }

    const cover = await getNotebookCoverObject(notebook.coverKey);
    if (!cover.Body) {
      return new Response("Not found", { status: 404 });
    }

    const supportedTypes = ["image/jpeg", "image/png", "image/webp"];
    const contentType =
      supportedTypes.find((type) => type === cover.ContentType) ??
      "application/octet-stream";

    return new Response(cover.Body.transformToWebStream(), {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Notebook cover retrieval failed.", error);
    return NextResponse.json(
      { message: "We couldn't load this notebook cover." },
      { status: 500 },
    );
  }
}
