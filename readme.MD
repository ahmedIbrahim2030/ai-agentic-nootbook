# Agentic Notebook

Agentic Notebook is a full-stack digital notebook for writing, sketching, planning, and collaborating with AI. Build multi-page notebooks from a range of templates, add rich content and freehand annotations, and use Claude-powered tools to summarize, rewrite, and add structured elements to a page.

## Features

- **AI-assisted editing** — Ask Claude to summarize, explain, rewrite, or generate page content in reply or write mode.
- **Notebook-aware tools** — AI can stage text, sticky notes, lists, tables, code, equations, and new pages for user review before saving.
- **Document context** — Attach PDF, DOCX, TXT, or Markdown files for AI analysis.
- **Flexible page editor** — Combine text, checklists, tables, code, equations, images, files, links, shapes, and sticky notes.
- **Freehand drawing** — Use pen, pencil, highlighter, eraser, lasso, and configurable shape tools with undo and redo.
- **Ready-made templates** — Choose blank, lined, grid, dotted, planner, creator, study, research, and developer layouts.
- **Notebook sharing** — Generate read or edit links and optionally restrict access to a specific email address.
- **Custom covers** — Select a built-in cover or upload a PNG, JPEG, or WebP cover image.
- **Exports** — Download the entire notebook as PDF, all pages as a PNG ZIP, or the current page as PNG/PDF.
- **Accounts and billing** — CloudHike authentication, Stripe subscription checkout, customer portal, and usage limits.
- **Custom AI providers** — Connect an OpenAI-compatible chat-completions backend directly from account settings.
- **S3-compatible storage** — Store uploaded covers and notebook assets in an S3-compatible object store.

## Tech Stack

| Area | Technology |
| --- | --- |
| Framework | Next.js 16, React 19 |
| Language | TypeScript |
| Styling | Tailwind CSS 4, custom CSS |
| Database | PostgreSQL with Drizzle ORM |
| Authentication | CloudHike Auth |
| AI | OpenAI-compatible chat-completions API |
| Billing | Stripe |
| Storage | S3-compatible object storage |
| Editor tools | PDF.js, Mammoth, KaTeX, react-markdown |

## Prerequisites

- Node.js 20.9 or newer
- npm
- PostgreSQL
- A CloudHike authentication project
- An OpenAI-compatible AI provider
- An S3-compatible object store
- A Stripe account for billing features

## Local Setup

### 1. Clone the repository

```bash
git clone https://github.com/ahmedIbrahim2030/ai-agentic-nootbook.git
cd ai-agentic-nootbook
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

```bash
cp .env.example .env
```

Update `.env` with your own database, authentication, AI, storage, and Stripe values.

### 4. Initialize the database

Use the checked-in migrations:

```bash
npx drizzle-kit migrate
```

For development, you can also push the current schema directly:

```bash
npm run db:push
```

Open Drizzle Studio to inspect the database:

```bash
npm run db:studio
```

### 5. Start the development server

```bash
npm run dev
```

Visit [http://localhost:3000](http://localhost:3000).

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `NEXT_PUBLIC_APP_URL` | Public local application URL |
| `APP_URL` | Canonical application URL used by Stripe |
| `DATABASE_URL` | PostgreSQL connection string used by the application |
| `DIRECT_URL` | Direct PostgreSQL connection string used by Drizzle migrations |
| `AUTH_URL` | CloudHike authentication API base URL |
| `AUTH_PUBLISHABLE_KEY` | CloudHike publishable API key |
| `AUTH_SECRET_KEY` | CloudHike server secret key |
| `AI_BASE_URL` | Default OpenAI-compatible chat-completions provider base URL |
| `AI_API_KEY` | Default AI provider API key |
| `CLOUDHIKE_ENCRYPTION_KEY` | Stable 32-byte base64 or 64-character hex key for connected AI credentials |
| `S3_ENDPOINT` | S3-compatible storage endpoint |
| `S3_REGION` | Storage region |
| `S3_BUCKET` | Storage bucket name |
| `S3_ACCESS_KEY_ID` | Storage access key |
| `S3_SECRET_ACCESS_KEY` | Storage secret key |
| `STRIPE_SECRET_KEY` | Stripe secret key |
| `STRIPE_PRICE_MONTHLY` | Stripe monthly recurring price ID |
| `STRIPE_PRICE_YEARLY` | Stripe yearly recurring price ID |
| `STRIPE_WEBHOOK_SECRET` | Stripe webhook signing secret |

Generate a stable connected-provider encryption key:

```bash
openssl rand -base64 32
```

> Never expose server secrets or `CLOUDHIKE_ENCRYPTION_KEY` through `NEXT_PUBLIC_` environment variables.

## Stripe Configuration

Create two recurring Stripe prices:

- Monthly: `$5/month`
- Yearly: `$39.99/year`

Add their IDs to `STRIPE_PRICE_MONTHLY` and `STRIPE_PRICE_YEARLY`, then register `POST /api/billing/webhook` in the Stripe Dashboard. Enable the webhook events:

- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`

For local webhook testing, use the Stripe CLI or an equivalent HTTPS tunnel.

See [billing and CloudHike Connect](docs/billing-and-connect.md) for additional billing and custom-provider notes.

## Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Next.js development server |
| `npm run build` | Create a production build |
| `npm run start` | Start the production server |
| `npm run lint` | Run ESLint |
| `npm run typecheck` | Run TypeScript without emitting files |
| `npm run db:generate` | Generate Drizzle migration files |
| `npm run db:push` | Push the Drizzle schema to PostgreSQL |
| `npm run db:studio` | Open Drizzle Studio |

## Project Structure

```text
app/
  api/             Route handlers for auth, AI, notebooks, assets, and billing
  notebooks/       Notebook shelf and editor pages
  shared/          Public or shared notebook routes
components/
  notebooks/       Notebook workspace, editor, tools, AI, sharing, and export UI
  billing/         Pricing and account billing components
  auth/            Authentication UI
db/
  schema.ts        PostgreSQL schema
drizzle/
  *.sql            Database migrations
lib/
  notebooks/       Notebook element and AI tool helpers
  subscriptions.ts Usage and plan limits
  notebook-*       Storage, sharing, authentication, and export helpers
docs/              Integration documentation
```

## Usage

1. Sign in or create an account.
2. Create a notebook and choose a cover and template.
3. Add text, lists, tables, code, equations, images, files, shapes, or sticky notes.
4. Use the drawing tray for freehand annotation.
5. Open the AI panel to summarize or rewrite content, attach documents, or stage generated elements.
6. Review AI preview actions before keeping or rejecting them.
7. Share the notebook or export it as PDF or images.
