# Billing and CloudHike Connect

## Stripe setup

Create recurring Stripe prices for **Monthly ($5/month)** and **Yearly ($39.99/year)**, then configure these server-side environment variables:

- `STRIPE_SECRET_KEY` (the server accepts the existing `Stripe_API_KEY` name too; use a secret `sk_…` key)
- `STRIPE_PRICE_MONTHLY`
- `STRIPE_PRICE_YEARLY`
- `STRIPE_WEBHOOK_SECRET`
- `APP_URL` (the canonical HTTPS origin of the deployed app)

Register `POST /api/billing/webhook` as a Stripe webhook endpoint for `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, and `customer.subscription.deleted`. Configure the Stripe customer portal to allow customers to update payment methods, change plans, and cancel subscriptions. Checkout and the customer portal run on Stripe-hosted pages; subscription entitlements are updated from signed webhook events.

Apply the checked-in database migrations before deploying the new routes with `npx drizzle-kit migrate`.

## CloudHike Connect

Set `CLOUDHIKE_ENCRYPTION_KEY` to a randomly generated 32-byte key (base64 or 64 hexadecimal characters). For example, `openssl rand -base64 32` generates a base64 key. Keep it stable and back it up securely: existing connected credentials cannot be decrypted if this key is lost or changed.

In Settings, enter a public HTTPS base URL for an OpenAI-compatible chat-completions API, its model name, and its API key. The API key is encrypted before storage and is only decrypted server-side when making AI requests. Connecting a backend bypasses Folio-managed notebook and AI usage caps; usage charges from the connected backend remain the user's responsibility.

Without a connected backend, the platform AI provider continues to use the existing `AI_BASE_URL` and `AI_API_KEY` configuration.

## Runtime

Use Node.js 20.9 or newer for Next.js 16 and the Stripe SDK. Configure Stripe secrets and the encryption key only in the server environment; do not expose them through `NEXT_PUBLIC_` variables.
