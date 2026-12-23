import "server-only";

import Stripe from "stripe";

let stripeClient: Stripe | null = null;

export function getStripe() {
  const secretKey = process.env.STRIPE_SECRET_KEY ?? process.env.Stripe_API_KEY;
  if (!secretKey) return null;
  stripeClient ??= new Stripe(secretKey);
  return stripeClient;
}

export function hasStripeSecretKey() {
  return Boolean(process.env.STRIPE_SECRET_KEY ?? process.env.Stripe_API_KEY);
}

export function getStripePriceId(plan: "monthly" | "yearly") {
  const priceId = plan === "monthly"
    ? process.env.STRIPE_PRICE_MONTHLY ?? process.env.STRIPE_MONTHLY_PRICE_ID
    : process.env.STRIPE_PRICE_YEARLY ?? process.env.STRIPE_YEARLY_PRICE_ID;

  return priceId?.startsWith("price_") ? priceId : null;
}

export function getAppOrigin() {
  const configured = process.env.APP_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    const isLocal = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (
      (url.protocol !== "https:" && !(isLocal && url.protocol === "http:")) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash
    ) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}
