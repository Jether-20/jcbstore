# JCBSTORE

An e-commerce portfolio project with a **single-tier affiliate program**.

> **Not MLM.** There are no downlines, no levels and no rewards for recruiting. Affiliates earn
> commissions **only on product sales** made through their own links.

Built with Next.js 16 (App Router, Server Components, Server Actions), React 19, TypeScript,
Tailwind CSS 4 and [shadcn/ui](https://ui.shadcn.com) (Radix, Nova preset, Lucide icons). Add more
components with `npx shadcn@latest add <name>`. Data is stored in SQLite through Node's built-in `node:sqlite` driver, so the
project runs with no external services.

## Getting started

Requires Node.js 22.13 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. The database is created and seeded automatically at
`data/jcbstore.db` on first request. To start fresh, stop the server and run `npm run db:reset`.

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
- Email/password accounts (scrypt hashing, hashed session tokens in httpOnly cookies)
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
| No downlines or recruiting rewards | `affiliates` table has no referrer/parent column (`src/lib/db.ts`); `joinAffiliateAction` credits nobody |
| Commission only on product sales | `calculateCommission` sums `price × qty × product rate` (`src/lib/affiliate.ts`) |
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
  components/                UI components
  lib/
    db.ts                    Schema, seed data, connection, transactions
    auth.ts, password.ts     Sessions and password hashing
    cart.ts, products.ts     Store queries
    affiliate.ts             Program rules, stats, commission math
    actions.ts               All Server Actions (mutations)
```

## Deployment note

SQLite in a local file is good for a demo and for a single server. On serverless hosting such as
Vercel the filesystem is not persistent, so swap `src/lib/db.ts` for a hosted database (for example
Postgres) before deploying. Set `NEXT_PUBLIC_SITE_URL` so affiliate links use your domain.
