import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { db, users } from "@/db";
import { encryptConnectApiKey, validateConnectBaseUrl } from "@/lib/cloudhike-connect";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { PLAN_LIMITS, activePlan } from "@/lib/subscriptions";
import { getAppOrigin, getStripePriceId, hasStripeSecretKey } from "@/lib/stripe";

export const runtime = "nodejs";

const settingsSchema = z.object({
  displayName: z.string().trim().min(1).max(120).optional(),
  preferences: z.object({
    theme: z.enum(["system", "light", "dark"]).optional(),
    emailProductUpdates: z.boolean().optional(),
    emailTips: z.boolean().optional(),
  }).strict().optional(),
  connect: z.union([
    z.null(),
    z.object({
      baseUrl: z.string().trim().min(1).max(500),
      model: z.string().trim().min(1).max(128),
      apiKey: z.string().max(4096).optional(),
    }).strict(),
  ]).optional(),
}).strict();

export async function GET() {
  try {
    let owner: Awaited<ReturnType<typeof getNotebookOwner>>;
    try {
      owner = await getNotebookOwner();
    } catch (error) {
      console.error("Account ownership could not be verified.", error);
      return NextResponse.json({ message: "We couldn't verify your account. Please try again." }, { status: 500 });
    }
    if (!owner) {
      return NextResponse.json({ message: "Sign in to view account settings." }, { status: 401 });
    }

    const [account] = await db.select().from(users)
      .where(eq(users.id, owner.id))
      .limit(1);
    if (!account) {
      return NextResponse.json({ message: "Your account settings could not be found." }, { status: 404 });
    }

    const plan = activePlan(account);
    const monthStart = new Date();
    monthStart.setUTCDate(1);
    monthStart.setUTCHours(0, 0, 0, 0);
    const used = account.usagePeriodStart < monthStart
      ? 0
      : plan === "free" ? account.aiUsageCount : account.aiPageCount;
    const connectedBackend = Boolean(account.connectBaseUrl);

    return NextResponse.json({
      profile: {
        displayName: account.displayName ?? account.name ?? "",
        email: account.email,
      },
      preferences: {
        theme: account.preferences.theme ?? "system",
        emailProductUpdates: account.preferences.emailProductUpdates ?? true,
        emailTips: account.preferences.emailTips ?? false,
      },
      subscription: {
        plan,
        status: account.subscriptionStatus,
        currentPeriodEnd: account.currentPeriodEnd?.toISOString() ?? null,
        cancelAtPeriodEnd: account.cancelAtPeriodEnd,
        aiUsage: used,
        aiLimit: connectedBackend ? null : PLAN_LIMITS[plan].aiLimit,
        aiUsageLabel: plan === "free" ? "AI feature uses" : "AI-generated pages",
        hasConnectedBackend: connectedBackend,
        connectBaseUrl: account.connectBaseUrl,
        connectModel: account.connectModel,
        billingConfigured: Boolean(
          hasStripeSecretKey() &&
          getStripePriceId("monthly") &&
          getStripePriceId("yearly") &&
          process.env.STRIPE_WEBHOOK_SECRET &&
          getAppOrigin(),
        ),
      },
    });
  } catch (error) {
    console.error("Account settings could not be loaded.", error);
    return NextResponse.json({ message: "We couldn't load your account settings." }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (Number(request.headers.get("content-length")) > 12_000) {
    return NextResponse.json({ message: "The settings request is too large." }, { status: 413 });
  }
  const owner = await getNotebookOwner();
  if (!owner) {
    return NextResponse.json({ message: "Sign in to update account settings." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Invalid account settings." }, { status: 400 });
  }
  const parsed = settingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Some account settings are invalid." }, { status: 400 });
  }

  const input = parsed.data;
  const changes: Partial<typeof users.$inferInsert> = {};
  if (input.displayName !== undefined) changes.displayName = input.displayName;
  if (input.preferences !== undefined) {
    const [account] = await db.select({ preferences: users.preferences })
      .from(users)
      .where(eq(users.id, owner.id))
      .limit(1);
    if (!account) {
      return NextResponse.json({ message: "Your account settings could not be found." }, { status: 404 });
    }
    changes.preferences = { ...account.preferences, ...input.preferences };
  }

  if (input.connect !== undefined) {
    if (input.connect === null) {
      changes.connectBaseUrl = null;
      changes.connectModel = null;
      changes.connectApiKey = null;
    } else {
      let safeUrl: boolean;
      try {
        safeUrl = await validateConnectBaseUrl(input.connect.baseUrl);
      } catch (error) {
        console.error("CloudHike Connect endpoint validation failed.", error);
        return NextResponse.json({ message: "We couldn't verify that backend address. Check the URL and try again." }, { status: 400 });
      }
      if (!safeUrl) {
        return NextResponse.json(
          { message: "Enter a public HTTPS API base URL (without /chat/completions)." },
          { status: 400 },
        );
      }
      changes.connectBaseUrl = input.connect.baseUrl.replace(/\/+$/, "");
      changes.connectModel = input.connect.model;
      if (input.connect.apiKey) {
        try {
          changes.connectApiKey = encryptConnectApiKey(input.connect.apiKey);
        } catch (error) {
          console.error("CloudHike Connect credentials could not be encrypted.", error);
          return NextResponse.json({ message: error instanceof Error ? error.message : "Backend credentials could not be stored." }, { status: 503 });
        }
      }
      if (!input.connect.apiKey) {
        const [account] = await db.select({ connectApiKey: users.connectApiKey })
          .from(users)
          .where(eq(users.id, owner.id))
          .limit(1);
        if (!account?.connectApiKey) {
          return NextResponse.json({ message: "Enter the API key for this backend." }, { status: 400 });
        }
      }
    }
  }

  try {
    if (Object.keys(changes).length > 0) {
      await db.update(users).set(changes).where(eq(users.id, owner.id));
    }
    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Account settings could not be saved.", error);
    return NextResponse.json({ message: "We couldn't save your settings. Please try again." }, { status: 500 });
  }
}
