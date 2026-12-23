import "server-only";

import { count, eq } from "drizzle-orm";
import { db, notebooks, users } from "@/db";

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const PLAN_LIMITS = {
  free: { notebooks: 2, aiLimit: 5 },
  monthly: { notebooks: null, aiLimit: 20 },
  yearly: { notebooks: null, aiLimit: 30 },
} as const;

export type PlanId = keyof typeof PLAN_LIMITS;

export function isPlanId(value: string): value is PlanId {
  return value === "free" || value === "monthly" || value === "yearly";
}

export function activePlan(
  user: {
    plan: string;
    subscriptionStatus: string;
    currentPeriodEnd: Date | null;
  },
): PlanId {
  if (user.plan === "free") return "free";
  const withinPaidPeriod = user.currentPeriodEnd
    ? user.currentPeriodEnd.getTime() > Date.now()
    : false;
  return user.subscriptionStatus === "active" ||
    user.subscriptionStatus === "trialing" ||
    (user.subscriptionStatus === "canceled" && withinPaidPeriod)
    ? isPlanId(user.plan) ? user.plan : "free"
    : "free";
}

export async function consumeAiUse(userId: number) {
  return db.transaction(async (transaction) => {
    const [account] = await transaction
      .select({
        plan: users.plan,
        subscriptionStatus: users.subscriptionStatus,
        currentPeriodEnd: users.currentPeriodEnd,
        aiUsageCount: users.aiUsageCount,
        usagePeriodStart: users.usagePeriodStart,
        connectBaseUrl: users.connectBaseUrl,
      })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!account) throw new Error("The account could not be found.");

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const plan = activePlan(account);
    const usage = account.usagePeriodStart < monthStart ? 0 : account.aiUsageCount;
    const hasConnectedBackend = Boolean(account.connectBaseUrl);
    const limit = PLAN_LIMITS[plan].aiLimit;
    if (plan !== "free" || hasConnectedBackend) {
      return {
        allowed: true as const,
        used: usage,
        limit: hasConnectedBackend ? null : limit,
        plan,
        hasConnectedBackend,
      };
    }
    if (!hasConnectedBackend && usage >= limit) {
      return { allowed: false as const, used: usage, limit, plan };
    }

    await transaction.update(users).set({
      aiUsageCount: usage + 1,
      usagePeriodStart: account.usagePeriodStart < monthStart
        ? monthStart
        : account.usagePeriodStart,
    }).where(eq(users.id, userId));

    return {
      allowed: true as const,
      used: usage + 1,
      limit: hasConnectedBackend ? null : limit,
      plan,
      hasConnectedBackend,
    };
  });
}

export async function consumeGeneratedPage(userId: number) {
  return db.transaction(async (transaction) => {
    const [account] = await transaction
      .select({
        plan: users.plan,
        subscriptionStatus: users.subscriptionStatus,
        currentPeriodEnd: users.currentPeriodEnd,
        aiPageCount: users.aiPageCount,
        usagePeriodStart: users.usagePeriodStart,
        connectBaseUrl: users.connectBaseUrl,
      })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    if (!account) throw new Error("The account could not be found.");

    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    const plan = activePlan(account);
    const usage = account.usagePeriodStart < monthStart ? 0 : account.aiPageCount;
    if (plan === "free" || account.connectBaseUrl) {
      return { allowed: true as const, used: usage, limit: null, plan };
    }
    const limit = PLAN_LIMITS[plan].aiLimit;
    if (usage >= limit) {
      return { allowed: false as const, used: usage, limit, plan };
    }

    await transaction.update(users).set({
      aiPageCount: usage + 1,
      usagePeriodStart: account.usagePeriodStart < monthStart
        ? monthStart
        : account.usagePeriodStart,
    }).where(eq(users.id, userId));

    return { allowed: true as const, used: usage + 1, limit, plan };
  });
}

export async function checkNotebookLimit(
  transaction: Transaction,
  userId: number,
) {
  const [account] = await transaction
    .select({
      plan: users.plan,
      subscriptionStatus: users.subscriptionStatus,
      currentPeriodEnd: users.currentPeriodEnd,
      connectBaseUrl: users.connectBaseUrl,
    })
    .from(users)
    .where(eq(users.id, userId))
    .for("update");
  if (!account) throw new Error("The account could not be found.");

  const plan = activePlan(account);
  const limit = PLAN_LIMITS[plan].notebooks;
  if (limit === null || account.connectBaseUrl) return null;

  const [result] = await transaction
    .select({ total: count() })
    .from(notebooks)
    .where(eq(notebooks.userId, userId));
  return result.total >= limit
    ? { used: result.total, limit }
    : null;
}

