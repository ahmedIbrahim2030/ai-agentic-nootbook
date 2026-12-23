import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import type Stripe from "stripe";
import { db, users } from "@/db";
import { getStripe, getStripePriceId } from "@/lib/stripe";

export const runtime = "nodejs";
const MAX_WEBHOOK_SIZE = 1_000_000;

async function readWebhookBody(request: Request) {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_WEBHOOK_SIZE) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

function customerId(subscription: Stripe.Subscription) {
  return typeof subscription.customer === "string"
    ? subscription.customer
    : subscription.customer.id;
}

function updateFromSubscription(subscription: Stripe.Subscription) {
  const item = subscription.items.data[0];
  const priceId = typeof item?.price === "string" ? item.price : item?.price.id;
  const selectedPlan = priceId === getStripePriceId("monthly")
    ? "monthly"
    : priceId === getStripePriceId("yearly")
      ? "yearly"
      : "free";
  const plan = selectedPlan !== "free" &&
    (subscription.status === "active" || subscription.status === "trialing")
    ? selectedPlan
    : "free";
  const periodEnd = item?.current_period_end;
  return {
    plan,
    subscriptionStatus: subscription.status,
    stripeCustomerId: customerId(subscription),
    stripeSubscriptionId: subscription.id,
    currentPeriodEnd: periodEnd ? new Date(periodEnd * 1000) : null,
    cancelAtPeriodEnd: subscription.cancel_at_period_end,
  };
}

export async function POST(request: Request) {
  if (Number(request.headers.get("content-length")) > MAX_WEBHOOK_SIZE) {
    return NextResponse.json({ message: "Stripe webhook payload is too large." }, { status: 413 });
  }
  const stripe = getStripe();
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  const signature = request.headers.get("stripe-signature");
  if (!stripe || !webhookSecret || !signature) {
    return NextResponse.json({ message: "Stripe webhook is not configured." }, { status: 503 });
  }

  let payload: string | null;
  try {
    payload = await readWebhookBody(request);
  } catch (error) {
    console.error("Stripe webhook body could not be read.", error);
    return NextResponse.json({ message: "Invalid Stripe webhook body." }, { status: 400 });
  }
  if (payload === null) {
    return NextResponse.json({ message: "Stripe webhook payload is too large." }, { status: 413 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(
      payload,
      signature,
      webhookSecret,
    );
  } catch (error) {
    console.error("Stripe webhook signature verification failed.", error);
    return NextResponse.json({ message: "Invalid Stripe webhook signature." }, { status: 400 });
  }

  try {
    if (
      event.type === "customer.subscription.created" ||
      event.type === "customer.subscription.updated" ||
      event.type === "customer.subscription.deleted"
    ) {
      const subscription = event.data.object;
      const values = updateFromSubscription(subscription);
      const appUserId = subscription.metadata.userId;
      const updated = appUserId
        ? await db.update(users).set(values)
            .where(eq(users.id, Number(appUserId))).returning({ id: users.id })
        : await db.update(users).set(values)
            .where(eq(users.stripeCustomerId, customerId(subscription)))
            .returning({ id: users.id });
      if (updated.length === 0) {
        console.error("Stripe subscription event did not match an account.", {
          eventId: event.id,
          customerId: customerId(subscription),
        });
        return NextResponse.json({ message: "Subscription account was not found." }, { status: 404 });
      }
    } else if (event.type === "checkout.session.completed") {
      const session = event.data.object;
      const userId = session.metadata?.userId ?? session.client_reference_id;
      const subscriptionId = typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id;
      const stripeCustomerId = typeof session.customer === "string"
        ? session.customer
        : session.customer?.id;
      if (userId && stripeCustomerId) {
        await db.update(users).set({
          stripeCustomerId,
          ...(subscriptionId ? { stripeSubscriptionId: subscriptionId } : {}),
        }).where(eq(users.id, Number(userId)));
      }
    }
    return NextResponse.json({ received: true });
  } catch (error) {
    console.error("Stripe webhook event could not be applied.", error);
    return NextResponse.json({ message: "Stripe webhook event could not be processed." }, { status: 500 });
  }
}
