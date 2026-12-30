# JCBSTORE

An e-commerce portfolio project with a **single-tier affiliate program**.

> **Not MLM.** There are no downlines, no levels and no rewards for recruiting. Affiliates earn
> commissions **only on product sales** made through their own links.

Built with Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript,
Tailwind CSS 4 and [shadcn/ui](https://ui.shadcn.com) (Radix, Nova preset, Lucide icons). Add more
components with `npx shadcn@latest add <name>`.

Data lives in **Neon Postgres** (hosted on Vercel) through **Prisma ORM 7**, and authentication is
handled by **[Better Auth](https://better-auth.com)** (email and password), with users and sessions
stored in the same database.

## Getting started

Requires Node.js 22 or newer and a Postgres database (for example Neon).

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL` and `BETTER_AUTH_SECRET`
   (generate one with `npx auth@latest secret` or `openssl rand -base64 32`).
2. Install, create the tables, and add demo data:

   ```bash
   npm install
   npm run db:migrate
   npm run db:seed
   ```

3. Start the app with `npm run dev` and open http://localhost:3000.

### Database scripts

| Script                             | What it does                                                                                                                                                     |
| ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `npm run db:generate`              | Regenerate the Prisma Client in `src/generated/prisma` (also runs on `npm install`)                                                                              |
| `npm run db:migrate`               | Development: apply pending migrations; after editing `prisma/schema.prisma`, add `-- --name <change>` to create a new one                                        |
| `npm run db:deploy`                | Production: apply pending migrations without prompts                                                                                                             |
| `npm run db:seed`                  | Add the demo store from `docs/seed-data.md`: settings, categories, 6 merchants and 45 products (needs `SEED_DEMO_PASSWORD`; safe to re-run)                      |
| `npm run db:seed:production`       | The same seed for production: needs a 16+ character `SEED_DEMO_PASSWORD` and asks you to type the database host first                                            |
| `npm run demo:activity`            | After `db:seed`: add demo customer and affiliates with 30 days of orders, clicks, approvals and payouts (safe to re-run)                                         |
| `npm run demo:activity:production` | The same for production: asks you to type the database host first (see `docs/runbooks/demo-accounts.md`)                                                         |
| `npm run admin:promote -- <email>` | Make an existing account an admin (used once for production; see below)                                                                                          |
| `npm run db:studio`                | Browse the database in Prisma Studio                                                                                                                             |
| `npm run auth:generate`            | Write Better Auth's expected models to `prisma/better-auth-reference.prisma` to compare with `prisma/schema.prisma` after changing Better Auth config or plugins |

### Demo merchants

`npm run db:seed` creates only the merchant owner accounts, all with the password in `SEED_DEMO_PASSWORD`
(set it in `.env.local`; never commit it). It never creates an admin and never touches other
accounts: make your own account an admin with `npm run admin:promote` (see below).

| Store               | Email                       | Status   | Products |
| ------------------- | --------------------------- | -------- | -------- |
| Brew Haven Coffee   | `brewhaven@jcbstore.test`   | Approved | 9        |
| Sweet Crumbs Bakery | `sweetcrumbs@jcbstore.test` | Approved | 12       |
| Habi Home & Living  | `habi@jcbstore.test`        | Approved | 8        |
| Lakad Lifestyle     | `lakad@jcbstore.test`       | Approved | 8        |
| Gadget Nook         | `gadgetnook@jcbstore.test`  | Approved | 8        |
| Lola Nena's Kakanin | `lolanena@jcbstore.test`    | Pending  | —        |

The seed only creates what is missing, so running it again changes nothing and keeps edits made
during a demo. An existing `.test` account that `SEED_DEMO_PASSWORD` does not log in is skipped
(someone else registered it), and so is a store name or product slug another merchant already uses.

`npm run demo:activity` adds `customer@`, `maria@` (affiliate `MARIA01`) and `juan@` (pending affiliate), all
`@jcbstore.test` with the same password, and their activity (`docs/seed-data.md` section 6).

### Seeding production

Production is seeded once, after the migrations are deployed:

1. Back up the production database (a Neon branch or snapshot).
2. Pull the variables: `vercel env pull .env.production.local --environment=production`.
3. Run the seed against production with a strong password (16+ characters, not the development one):

   ```bash
   DATABASE_URL="<production DATABASE_URL_UNPOOLED>" SEED_DEMO_PASSWORD="<strong password>" npm run db:seed:production
   ```

   It shows the database host and continues only if you type it back.

4. Delete `.env.production.local` and check `/products` on the live site.

### Product images and profile pictures (Vercel Blob)

Merchants upload product images, and users upload profile pictures, to a public Vercel Blob store. Create it once and connect it to the
project for all environments, then pull the variables:

```bash
vercel blob create-store jcbstore-products
vercel env pull .env.local --yes
```

This sets `BLOB_READ_WRITE_TOKEN`. Without it, local development saves uploads in `public/uploads/`
(git-ignored); production refuses uploads until the store is connected.

### Admin in production

Production is never seeded and no admin password is stored anywhere. Register a normal account
on the live site, then promote it once from your machine against the production database:

```bash
vercel env pull .env.production.local --environment=production
DATABASE_URL="<production DATABASE_URL_UNPOOLED>" npm run admin:promote -- you@example.com
```

Delete `.env.production.local` afterwards.

## Features

**Store**

- Product catalog with categories and product pages
- Cookie-based cart; prices and stock are always re-read from the database at checkout
- Email/password accounts with Better Auth (sessions in Postgres, signed cookie cache); `role` field for admins
- Demo checkout (no real payment) with stock checks inside a transaction
- Order history

**Affiliate program**

- Any registered user can join for free and gets a unique code (`JCB-XXXXXX`)
- Links: `/r/CODE` for the store, `/r/CODE?to=/products/slug` for a product
- Click tracking and a 30-day attribution cookie (last click wins)
- Per-product commission rates (8–15% by category)
- Dashboard: clicks, referred orders, conversion rate, referred sales, earnings by status, ready-made links

**Admin**

- Approve commissions and mark them paid (`pending → approved → paid`)
- Refund orders: restocks items and voids unpaid commissions
- Suspend or reactivate affiliates

## Program rules and where they're enforced

| Rule                               | Where                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| No downlines or recruiting rewards | `affiliates` table has no referrer/parent column (`prisma/schema.prisma`); `joinAffiliateAction` credits nobody |
| Commission only on product sales   | `calculateCommission` sums `price × qty × product rate` (`src/lib/commission.ts`)                               |
| No self-referrals                  | `checkoutAction` ignores the referral when the affiliate is the buyer (`src/lib/actions.ts`)                    |
| Refunds void commissions           | `refundOrderAction`                                                                                             |
| Rate locked at time of sale        | `order_items.commission_bps` stores the rate used                                                               |
| Suspended affiliates stop earning  | `getActiveAffiliateByCode` only matches active affiliates                                                       |

## Project structure

```
src/
  app/
    page.tsx                 Home
    products/                Catalog and product pages
    cart/                    Cart and checkout
    orders/[id]/             Order confirmation
    account/                 Customer orders
    login/, register/        Auth
    affiliate/               Program page and dashboard
    admin/                   Admin console
    r/[code]/route.ts        Affiliate link tracking and redirect
    api/auth/[...all]/       Better Auth route handler
  components/                UI components (shadcn/ui in components/ui)
  db/
    index.ts                 Prisma Client (Postgres driver adapter)
  generated/prisma/          Generated Prisma Client (git-ignored)
  lib/
    auth.ts                  Better Auth server config
    session.ts               getCurrentUser / requireUser / requireAdmin
    cart.ts, products.ts     Store queries
    affiliate.ts             Program rules and affiliate stats
    commission.ts            Commission math
    admin.ts                 Admin console queries
    actions.ts               All Server Actions (mutations)
prisma/
  schema.prisma              Better Auth, store and affiliate models
  migrations/                SQL migrations
prisma.config.ts             Prisma CLI config (schema path, DATABASE_URL, seed)
scripts/seed.ts              Demo data
```

## Deployment note

On Vercel, set `DATABASE_URL` and `BETTER_AUTH_SECRET` for every environment. Set `BETTER_AUTH_URL`
to your production domain in Production only; leave it unset in Preview so Better Auth uses the
preview URL. Run `npm run db:deploy` against the production database before the first deploy.
Set `NEXT_PUBLIC_SITE_URL` so affiliate links use your domain.
