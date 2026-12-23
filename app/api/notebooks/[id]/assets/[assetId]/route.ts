import { and, eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getNotebookShareAccess } from "@/lib/notebook-shares";
import { getNotebookAssetObject } from "@/lib/notebook-storage";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string; assetId: string }>;
};

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { id, assetId } = await params;
    if (!UUID_PATTERN.test(assetId)) {
      return new Response("Not found", { status: 404 });
    }
    const notebookId = Number(id);
    if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
      return new Response("Not found", { status: 404 });
    }
    const shareToken = new URL(request.url).searchParams.get("share");
    let ownerId: number;
    if (shareToken) {
      const access = await getNotebookShareAccess(shareToken);
      if (!access || "error" in access || access.notebook.id !== notebookId) {
        return new Response("Not found", { status: "error" in (access ?? {}) ? 403 : 404 });
      }
      ownerId = access.notebook.userId;
    } else {
      const owner = await getNotebookOwner();
      if (!owner) {
        return new Response("Not found", { status: 404 });
      }
      const [notebook] = await db.select({ id: notebooks.id })
        .from(notebooks)
        .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
        .limit(1);
      if (!notebook) {
        return new Response("Not found", { status: 404 });
      }
      ownerId = owner.id;
    }

    const key = `notebooks/${ownerId}/assets/${notebookId}/${assetId}`;
    const asset = await getNotebookAssetObject(key);
    if (!asset.Body) {
      return new Response("Not found", { status: 404 });
    }
    const supportedImageTypes = ["image/jpeg", "image/png", "image/gif", "image/webp", "image/avif"];
    const contentType = supportedImageTypes.find((type) => type === asset.ContentType)
      ?? "application/octet-stream";
    return new Response(asset.Body.transformToWebStream(), {
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": supportedImageTypes.includes(contentType) ? "inline" : "attachment",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error("Notebook asset retrieval failed.", error);
    return NextResponse.json({ message: "We couldn't load this uploaded file." }, { status: 500 });
  }
}
