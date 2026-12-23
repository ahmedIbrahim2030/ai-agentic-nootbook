import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, users } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getAppOrigin, getStripe, getStripePriceId } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let owner: Awaited<ReturnType<typeof getNotebookOwner>>;
  try {
    owner = await getNotebookOwner();
  } catch (error) {
    console.error("Checkout account ownership could not be verified.", error);
    return NextResponse.json({ message: "We couldn't verify your account. Please try again." }, { status: 500 });
  }
  if (!owner) {
    return NextResponse.json({ message: "Sign in to choose a plan." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ message: "Choose a valid plan." }, { status: 400 });
  }
  const plan = body && typeof body === "object" && "plan" in body
    ? body.plan
    : null;
  if (plan !== "monthly" && plan !== "yearly") {
    return NextResponse.json({ message: "Choose a valid plan." }, { status: 400 });
  }

  const stripe = getStripe();
  const priceId = getStripePriceId(plan);
  const origin = getAppOrigin();
  if (!stripe || !origin || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ message: "Billing is not configured yet. Please contact support." }, { status: 503 });
  }
  if (!priceId) {
    console.error(`Stripe ${plan} price is not configured as a price_… ID.`);
    return NextResponse.json({ message: "Billing is not configured yet. Please contact support." }, { status: 503 });
  }

  try {
    const [account] = await db.select({
      email: users.email,
      stripeCustomerId: users.stripeCustomerId,
      plan: users.plan,
      subscriptionStatus: users.subscriptionStatus,
    }).from(users).where(eq(users.id, owner.id)).limit(1);
    if (!account) {
      return NextResponse.json({ message: "Your account could not be found." }, { status: 404 });
    }
    if (
      account.plan !== "free" &&
      (account.subscriptionStatus === "active" || account.subscriptionStatus === "trialing")
    ) {
      return NextResponse.json(
        { message: "Manage your current subscription from billing settings." },
        { status: 409 },
      );
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: `${origin}/settings?billing=success`,
      cancel_url: `${origin}/pricing?billing=cancelled`,
      client_reference_id: String(owner.id),
      metadata: { userId: String(owner.id), plan },
      subscription_data: {
        metadata: { userId: String(owner.id), plan },
      },
      ...(account.stripeCustomerId
        ? { customer: account.stripeCustomerId }
        : { customer_email: account.email }),
    });

    if (!session.url) {
      throw new Error("Stripe did not return a checkout URL.");
    }
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Stripe checkout could not be started.", error);
    return NextResponse.json({ message: "We couldn't start checkout. Please try again." }, { status: 502 });
  }
}
