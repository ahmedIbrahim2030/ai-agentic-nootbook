import { and, asc, eq, inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, notebookPageElements, notebookPages, notebooks } from "@/db";
import {
  NOTEBOOK_ELEMENT_KINDS,
  type NotebookElementKind,
} from "@/lib/notebook-elements";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getNotebookShareAccess } from "@/lib/notebook-shares";
import { isNotebookTemplateId } from "@/lib/notebook-options";

export const runtime = "nodejs";

const MAX_PAGES = 100;
const MAX_ELEMENTS = 1000;
const MAX_DOCUMENT_SIZE = 3 * 1024 * 1024;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type RouteContext = {
  params: Promise<{ id: string }>;
};

async function getAccess(id: string, request: Request, write = false) {
  const notebookId = Number(id);
  if (!Number.isSafeInteger(notebookId) || notebookId < 1) {
    return { response: NextResponse.json({ message: "Notebook not found." }, { status: 404 }) };
  }
  const shareToken = request.headers.get("x-notebook-share");
  if (shareToken) {
    const access = await getNotebookShareAccess(shareToken);
    if (!access) {
      return { response: NextResponse.json({ message: "Share link not found." }, { status: 404 }) };
    }
    if ("error" in access) {
      return { response: NextResponse.json({ message: access.error }, { status: access.status }) };
    }
    if (access.notebook.id !== notebookId) {
      return { response: NextResponse.json({ message: "Notebook not found." }, { status: 404 }) };
    }
    if (write && access.share.permission !== "edit") {
      return { response: NextResponse.json({ message: "This share link is read-only." }, { status: 403 }) };
    }
    return { notebookId };
  }

  const owner = await getNotebookOwner();
  if (!owner) {
    return { response: NextResponse.json({ message: "Sign in to manage notebooks." }, { status: 401 }) };
  }
  const [notebook] = await db
    .select({ id: notebooks.id })
    .from(notebooks)
    .where(and(eq(notebooks.id, notebookId), eq(notebooks.userId, owner.id)))
    .limit(1);
  if (!notebook) {
    return { response: NextResponse.json({ message: "Notebook not found." }, { status: 404 }) };
  }
  return { notebookId, owner };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function isValidStrokeData(value: Record<string, unknown>, width: number, height: number) {
  if (
    (value.tool !== "pen" && value.tool !== "pencil" && value.tool !== "highlighter") ||
    typeof value.color !== "string" ||
    !/^#[0-9a-f]{6}$/i.test(value.color) ||
    typeof value.size !== "number" ||
    !Number.isFinite(value.size) ||
    value.size < 1 ||
    value.size > 44 ||
    typeof value.opacity !== "number" ||
    !Number.isFinite(value.opacity) ||
    value.opacity < 0 ||
    value.opacity > 1 ||
    !Array.isArray(value.paths)
  ) {
    return false;
  }
  let totalPoints = 0;
  return value.paths.length > 0 && value.paths.every((path) => {
    if (!Array.isArray(path) || path.length === 0) return false;
    totalPoints += path.length;
    return path.length <= 500 && path.every((point) =>
      isRecord(point) &&
      typeof point.x === "number" &&
      Number.isFinite(point.x) &&
      point.x >= 0 &&
      point.x <= width &&
      typeof point.y === "number" &&
      Number.isFinite(point.y) &&
      point.y >= 0 &&
      point.y <= height &&
      typeof point.p === "number" &&
      Number.isFinite(point.p) &&
      point.p >= 0 &&
      point.p <= 1,
    );
  }) && totalPoints <= 500;
}

function isValidPage(value: unknown) {
  if (!isRecord(value) || !UUID_PATTERN.test(String(value.id))) {
    return false;
  }
  if (!isNotebookTemplateId(value.templateId) || !Array.isArray(value.elements)) {
    return false;
  }
  return value.elements.every((element) => {
    if (!isRecord(element) || !UUID_PATTERN.test(String(element.id))) {
      return false;
    }
    if (!NOTEBOOK_ELEMENT_KINDS.includes(element.kind as NotebookElementKind)) {
      return false;
    }
    const coordinates = [element.x, element.y, element.width, element.height];
    if (
      !coordinates.every((coordinate) =>
        typeof coordinate === "number" && Number.isFinite(coordinate)
      ) ||
      (element.x as number) < -10000 ||
      (element.x as number) > 10000 ||
      (element.y as number) < -10000 ||
      (element.y as number) > 10000 ||
      (element.width as number) <= 0 ||
      (element.width as number) > 2000 ||
      (element.height as number) <= 0 ||
      (element.height as number) > 2000 ||
      !isRecord(element.data)
    ) {
      return false;
    }
    if (
      element.kind === "stroke" &&
      !isValidStrokeData(element.data, element.width as number, element.height as number)
    ) {
      return false;
    }
    if (typeof element.data.url === "string") {
      try {
        const url = new URL(element.data.url);
        if (url.protocol !== "https:" && url.protocol !== "http:") {
          return false;
        }
      } catch {
        return false;
      }
    }
    return JSON.stringify(element.data).length <= 32000;
  });
}

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await getAccess(id, request);
    if ("response" in access) {
      return access.response;
    }
    const pages = await db
      .select()
      .from(notebookPages)
      .where(eq(notebookPages.notebookId, access.notebookId))
      .orderBy(asc(notebookPages.position));
    const pageIds = pages.map((page) => page.id);
    const elementRows = pageIds.length
      ? await db.select().from(notebookPageElements)
          .where(
            inArray(notebookPageElements.pageId, pageIds),
          )
          .orderBy(asc(notebookPageElements.position))
      : [];

    return NextResponse.json({
      pages: pages.map((page) => ({
        id: page.id,
        templateId: page.templateId,
        elements: elementRows
          .filter((element) => element.pageId === page.id)
          .map(({ id: elementId, kind, x, y, width, height, data }) => ({
            id: elementId,
            kind,
            x,
            y,
            width,
            height,
            data,
          })),
      })),
    });
  } catch (error) {
    console.error("Notebook pages could not be loaded.", error);
    return NextResponse.json({ message: "We couldn't load this notebook's pages." }, { status: 500 });
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  try {
    const { id } = await params;
    const access = await getAccess(id, request, true);
    if ("response" in access) {
      return access.response;
    }
    const contentLength = Number(request.headers.get("content-length"));
    if (contentLength > MAX_DOCUMENT_SIZE) {
      return NextResponse.json({ message: "This notebook is too large to save." }, { status: 413 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ message: "Invalid notebook pages." }, { status: 400 });
    }
    if (!isRecord(body) || !Array.isArray(body.pages) || body.pages.length < 1 || body.pages.length > MAX_PAGES) {
      return NextResponse.json({ message: "A notebook must have between 1 and 100 pages." }, { status: 400 });
    }
    if (!body.pages.every(isValidPage)) {
      return NextResponse.json({ message: "Some page content is invalid." }, { status: 400 });
    }
    const pages = body.pages as Array<{
      id: string;
      templateId: string;
      elements: Array<{
        id: string;
        kind: NotebookElementKind;
        x: number;
        y: number;
        width: number;
        height: number;
        data: Record<string, unknown>;
      }>;
    }>;
    const elementCount = pages.reduce((total, page) => total + page.elements.length, 0);
    const ids = pages.flatMap((page) => [page.id, ...page.elements.map((element) => element.id)]);
    if (elementCount > MAX_ELEMENTS || new Set(ids).size !== ids.length) {
      return NextResponse.json({ message: "This notebook contains too many or duplicate items." }, { status: 400 });
    }
    if (JSON.stringify(body).length > MAX_DOCUMENT_SIZE) {
      return NextResponse.json({ message: "This notebook is too large to save." }, { status: 413 });
    }

    await db.transaction(async (transaction) => {
      await transaction.delete(notebookPages).where(eq(notebookPages.notebookId, access.notebookId));
      await transaction.insert(notebookPages).values(
        pages.map((page, position) => ({
          id: page.id,
          notebookId: access.notebookId,
          position,
          templateId: page.templateId,
        })),
      );
      const elementRows = pages.flatMap((page) =>
        page.elements.map((element, position) => ({
          id: element.id,
          pageId: page.id,
          position,
          kind: element.kind,
          x: element.x,
          y: element.y,
          width: element.width,
          height: element.height,
          data: element.data,
        })),
      );
      if (elementRows.length) {
        await transaction.insert(notebookPageElements).values(elementRows);
      }
      await transaction.update(notebooks).set({ updatedAt: new Date() })
        .where(eq(notebooks.id, access.notebookId));
    });
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Notebook pages could not be saved.", error);
    return NextResponse.json({ message: "We couldn't save your changes. Please try again." }, { status: 500 });
  }
}
