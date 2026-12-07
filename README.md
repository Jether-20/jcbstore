# JCBSTORE

An e-commerce portfolio project with a **single-tier affiliate program**.

> **Not MLM.** There are no downlines, no levels and no rewards for recruiting. Affiliates earn
> commissions **only on product sales** made through their own links.

Built with Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript,
Tailwind CSS 4 and [shadcn/ui](https://ui.shadcn.com) (Radix, Nova preset, Lucide icons). Add more
components with `npx shadcn@latest add <name>`.

Data lives in **Neon Postgres** (hosted on Vercel) through **Drizzle ORM**, and authentication is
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

| Script | What it does |
| ------ | ------------ |
| `npm run db:generate` | Create a new SQL migration in `drizzle/` after changing `src/db/*-schema.ts` |
| `npm run db:migrate` | Apply pending migrations to `DATABASE_URL` |
| `npm run db:seed` | Add demo products, accounts and affiliate history (skips if products exist) |
| `npm run db:studio` | Browse the database in Drizzle Studio |
| `npm run auth:generate` | Regenerate `src/db/auth-schema.ts` after changing Better Auth config or plugins |

### Demo accounts

| Role      | Email                    | Password    |
| --------- | ------------------------ | ----------- |
| Admin     | `admin@jcbstore.dev`     | `admin1234` |
| Affiliate | `affiliate@jcbstore.dev` | `demo1234`  |
| Customer  | `customer@jcbstore.dev`  | `demo1234`  |

The demo affiliate's code is `DEMO10`. Try http://localhost:3000/r/DEMO10?to=/products/lumen-desk-lamp,
then log in as the customer and check out.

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

| Rule | Where |
| ---- | ----- |
| No downlines or recruiting rewards | `affiliates` table has no referrer/parent column (`src/db/app-schema.ts`); `joinAffiliateAction` credits nobody |
| Commission only on product sales | `calculateCommission` sums `price × qty × product rate` (`src/lib/commission.ts`) |
| No self-referrals | `checkoutAction` ignores the referral when the affiliate is the buyer (`src/lib/actions.ts`) |
| Refunds void commissions | `refundOrderAction` |
| Rate locked at time of sale | `order_items.commission_bps` stores the rate used |
| Suspended affiliates stop earning | `getActiveAffiliateByCode` only matches active affiliates |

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
    index.ts                 Postgres pool + Drizzle client
    auth-schema.ts           Better Auth tables (generated)
    app-schema.ts            Store and affiliate tables
  lib/
    auth.ts                  Better Auth server config
    session.ts               getCurrentUser / requireUser / requireAdmin
    cart.ts, products.ts     Store queries
    affiliate.ts             Program rules and affiliate stats
    commission.ts            Commission math
    admin.ts                 Admin console queries
    actions.ts               All Server Actions (mutations)
drizzle/                     SQL migrations
scripts/seed.ts              Demo data
```

## Deployment note

On Vercel, set `DATABASE_URL` and `BETTER_AUTH_SECRET` for every environment. Set `BETTER_AUTH_URL`
to your production domain in Production only; leave it unset in Preview so Better Auth uses the
preview URL. Run `npm run db:migrate` against the production database before the first deploy.
Set `NEXT_PUBLIC_SITE_URL` so affiliate links use your domain.
