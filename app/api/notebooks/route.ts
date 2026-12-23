import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db, notebookPages, notebooks } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { checkNotebookLimit } from "@/lib/subscriptions";
import {
  isNotebookCoverId,
  isNotebookTemplateId,
} from "@/lib/notebook-options";
import {
  deleteNotebookCover,
  isSupportedNotebookCover,
  uploadNotebookCover,
} from "@/lib/notebook-storage";

export const runtime = "nodejs";

const MAX_REQUEST_SIZE = 6 * 1024 * 1024;
const MAX_NOTEBOOK_NAME_LENGTH = 80;

class NotebookLimitError extends Error {
  constructor(readonly used: number, readonly limit: number) {
    super("The free plan includes up to two notebooks.");
  }
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_REQUEST_SIZE) {
    return NextResponse.json(
      { message: "Cover images must be 5 MB or smaller." },
      { status: 413 },
    );
  }

  let owner;
  try {
    owner = await getNotebookOwner();
  } catch (error) {
    console.error("Notebook owner lookup failed.", error);
    return NextResponse.json(
      { message: "We couldn't verify your account. Please try again." },
      { status: 500 },
    );
  }
  if (!owner) {
    return NextResponse.json({ message: "Sign in to create a notebook." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ message: "Invalid notebook details." }, { status: 400 });
  }

  const rawName = formData.get("name");
  const templateId = formData.get("templateId");
  const coverId = formData.get("coverId");
  const coverInput = formData.get("cover");
  const name = typeof rawName === "string" ? rawName.trim() : "";

  if (!name || name.length > MAX_NOTEBOOK_NAME_LENGTH) {
    return NextResponse.json(
      { message: "Notebook names must be between 1 and 80 characters." },
      { status: 400 },
    );
  }
  if (!isNotebookTemplateId(templateId) || !isNotebookCoverId(coverId)) {
    return NextResponse.json(
      { message: "Choose a valid notebook cover and page template." },
      { status: 400 },
    );
  }
  if (coverInput !== null && !(coverInput instanceof File)) {
    return NextResponse.json({ message: "Choose a valid cover image." }, { status: 400 });
  }
  if (coverInput instanceof File && !isSupportedNotebookCover(coverInput)) {
    return NextResponse.json(
      { message: "Choose a PNG, JPEG, or WebP image up to 5 MB." },
      { status: 400 },
    );
  }

  let uploadedKey: string | undefined;
  try {
    if (coverInput instanceof File) {
      const upload = await uploadNotebookCover(owner.id, coverInput);
      uploadedKey = upload.key;
    }

    const notebook = await db.transaction(async (transaction) => {
      const limit = await checkNotebookLimit(transaction, owner.id);
      if (limit) {
        throw new NotebookLimitError(limit.used, limit.limit);
      }
      const [createdNotebook] = await transaction
        .insert(notebooks)
        .values({
          userId: owner.id,
          name,
          coverId,
          coverKey: uploadedKey ?? null,
          templateId,
        })
        .returning();
      await transaction.insert(notebookPages).values({
        id: randomUUID(),
        notebookId: createdNotebook.id,
        position: 0,
        templateId,
      });
      return createdNotebook;
    });

    return NextResponse.json(
      {
        notebook: {
          id: notebook.id,
          name: notebook.name,
          coverId: notebook.coverId,
          templateId: notebook.templateId,
          coverUrl: notebook.coverKey
            ? `/api/notebooks/${notebook.id}/cover`
            : null,
          updatedAt: notebook.updatedAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (uploadedKey) {
      try {
        await deleteNotebookCover(uploadedKey);
      } catch (cleanupError) {
        console.error("Failed to clean up an unlinked notebook cover.", cleanupError);
      }
    }
    if (error instanceof NotebookLimitError) {
      return NextResponse.json({
        code: "notebook_limit_reached",
        message: "The free plan includes up to two notebooks.",
        used: error.used,
        limit: error.limit,
      }, { status: 403 });
    }
    console.error("Notebook creation failed.", error);
    return NextResponse.json(
      { message: "We couldn't create your notebook. Please try again." },
      { status: 500 },
    );
  }
}
