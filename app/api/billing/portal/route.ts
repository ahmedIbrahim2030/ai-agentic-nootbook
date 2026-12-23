import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db, users } from "@/db";
import { getNotebookOwner } from "@/lib/notebook-auth";
import { getAppOrigin, getStripe } from "@/lib/stripe";

export const runtime = "nodejs";

export async function POST() {
  let owner: Awaited<ReturnType<typeof getNotebookOwner>>;
  try {
    owner = await getNotebookOwner();
  } catch (error) {
    console.error("Billing account ownership could not be verified.", error);
    return NextResponse.json({ message: "We couldn't verify your account. Please try again." }, { status: 500 });
  }
  if (!owner) {
    return NextResponse.json({ message: "Sign in to manage billing." }, { status: 401 });
  }
  const stripe = getStripe();
  const origin = getAppOrigin();
  if (!stripe || !origin || !process.env.STRIPE_WEBHOOK_SECRET) {
    return NextResponse.json({ message: "Billing is not configured yet. Please contact support." }, { status: 503 });
  }

  try {
    const [account] = await db.select({ stripeCustomerId: users.stripeCustomerId })
      .from(users).where(eq(users.id, owner.id)).limit(1);
    if (!account?.stripeCustomerId) {
      return NextResponse.json({ message: "No paid subscription is linked to this account yet." }, { status: 409 });
    }
    const session = await stripe.billingPortal.sessions.create({
      customer: account.stripeCustomerId,
      return_url: `${origin}/settings`,
    });
    return NextResponse.json({ url: session.url });
  } catch (error) {
    console.error("Stripe billing portal could not be opened.", error);
    return NextResponse.json({ message: "We couldn't open billing management. Please try again." }, { status: 502 });
  }
}
