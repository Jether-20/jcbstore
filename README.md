# JCBSTORE

A multi-merchant marketplace with a single-tier affiliate program, for the Philippines. Merchants sell, customers pay with GCash (simulated), affiliates earn a commission on the sales they refer, and an admin runs the platform.

**Live site: [jcbstore.vercel.app](https://jcbstore.vercel.app)**

> This is a portfolio demo. No real payments are processed. The affiliate program is not MLM: no downlines, no levels, no sign-up fees, and commissions come only from product sales.

![Home page: hero banner and featured products](docs/screenshots/home.webp)

| Affiliate dashboard                                                                                        | Merchant dashboard                                                                               |
| ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| ![Affiliate dashboard: referral link, clicks, orders, earnings](docs/screenshots/affiliate-dashboard.webp) | ![Merchant dashboard: sales, earnings, orders to ship](docs/screenshots/merchant-dashboard.webp) |

| Product page                                                                     | Customer orders                                                                 |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| ![Product page: photo, price, stock, add to cart](docs/screenshots/product.webp) | ![Customer orders with status and total](docs/screenshots/customer-orders.webp) |

<img src="docs/screenshots/products-phone.webp" alt="Product list on a phone" width="280">

## Features

**Customers**

- Register with only an email and a password
- Browse by category, sort, and search with suggestions
- One cart for products from several merchants, one GCash payment, and a status per merchant

**Merchants**

- Apply with store details; an admin approves
- Manage products, images, stock and the commission rate of each product
- Ship and deliver their part of an order, follow earnings, request payouts

**Affiliates**

- Apply for free; an admin approves and the affiliate gets a code such as `MARIA01`
- Share any page with `?ref=CODE`: the last click wins and counts for 30 days
- Dashboard with clicks, referred orders, conversion rate and earnings by status

**Admin**

- Review merchants and affiliates; manage categories and products; set the platform rates
- Refund orders, approve earnings after the return window, and mark payouts as paid

## How the money works

Each order item is split when the payment is confirmed, and the rates of that moment are saved with it:

```
merchant earning = item total - platform fee - affiliate commission
```

| Rule                                                                               | Where                                                                                            |
| ---------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Money is stored in whole centavos; the three parts always add up to the item total | [`domain/split.ts`](src/server/domain/split.ts), [`domain/money.ts`](src/server/domain/money.ts) |
| An order is paid only after a signed payment event, never from the browser         | [`services/payment-webhook.ts`](src/server/services/payment-webhook.ts)                          |
| The same payment event twice changes nothing                                       | `WebhookEvent` in [`schema.prisma`](prisma/schema.prisma)                                        |
| Affiliates earn nothing on their own orders; look-alike accounts are flagged       | [`domain/referral.ts`](src/server/domain/referral.ts)                                            |
| Earnings go from pending to approved to paid; a refund reverses them               | [`services/earnings.ts`](src/server/services/earnings.ts)                                        |

## Tech stack

| Part      | Choice                                                                   |
| --------- | ------------------------------------------------------------------------ |
| App       | Next.js 16 (App Router, Server Components, Server Actions), React 19     |
| Language  | TypeScript, with Zod for input                                           |
| Database  | Neon PostgreSQL with Prisma ORM 7                                        |
| Accounts  | Better Auth: email and password, sessions in the database                |
| Interface | Tailwind CSS 4, shadcn/ui, Lucide icons                                  |
| Tests     | Vitest (1,100 unit and component tests), Playwright and axe (end to end) |
| Hosting   | Vercel in Singapore, Vercel Blob for images, GitHub Actions for checks   |

On the live site, Lighthouse (phone, December 30, 2026) gives 100 for Accessibility, Best Practices and SEO on the home, product list and product pages. Median Performance is above 90 on the home and product pages and 86 on the product list.

## Demo accounts

The demo password is not published, because these accounts can change the store. Ask the owner for it, or register your own account on the live site.

| Role                | Email                                                                                |
| ------------------- | ------------------------------------------------------------------------------------ |
| Customer            | `customer@jcbstore.test`                                                             |
| Affiliate, approved | `maria@jcbstore.test` (code `MARIA01`)                                               |
| Affiliate, pending  | `juan@jcbstore.test`                                                                 |
| Merchant, approved  | `brewhaven@`, `sweetcrumbs@`, `habi@`, `lakad@`, `gadgetnook@`, all `@jcbstore.test` |
| Merchant, pending   | `lolanena@jcbstore.test`                                                             |

There is no shared admin account. The customer and affiliate accounts come from `npm run demo:activity`, the merchants from `npm run db:seed`.

## Run it locally

You need Node.js 22 or newer and a PostgreSQL database, for example a free one from Neon.

1. Copy `.env.example` to `.env.local` and fill in:

   | Name                                                                 | Value                                             |
   | -------------------------------------------------------------------- | ------------------------------------------------- |
   | `DATABASE_URL`, `DATABASE_URL_UNPOOLED`                              | Your database (the same URL twice also works)     |
   | `BETTER_AUTH_URL`                                                    | `http://localhost:3000`                           |
   | `BETTER_AUTH_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `REFERRAL_HASH_SALT` | A different value each: `openssl rand -base64 32` |
   | `SEED_DEMO_PASSWORD`                                                 | Your own password for the demo accounts           |

   Leave the others empty. Without a Blob token, uploads are saved in `public/uploads`.

2. Install, create the tables and add the demo store:

   ```bash
   npm install
   npm run db:deploy
   npm run db:seed
   npm run demo:activity
   ```

   The last command is optional: it adds 30 days of orders, clicks and payouts.

3. Run `npm run dev` and open http://localhost:3000.

To see the admin pages, register an account and run `npm run admin:promote -- you@example.com`.

## Commands

| Command                                                     | What it does                                            |
| ----------------------------------------------------------- | ------------------------------------------------------- |
| `npm test`                                                  | Unit and component tests                                |
| `npm run test:e2e`                                          | End-to-end tests; needs the seeded database             |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | The other checks CI runs                                |
| `npm run db:migrate -- --name <change>`                     | Create a migration after editing `prisma/schema.prisma` |
| `npm run db:studio`                                         | Browse the database                                     |
| `npm run demo:reset-passwords`                              | Set a new password on the demo accounts                 |

## Deployment

1. Connect a Neon database and a public Vercel Blob store to the Vercel project.
2. Set the variables from [system design, section 7](docs/04-system-design.md#7-environment-variables), and `NEXT_PUBLIC_SITE_URL` for the address used in referral links.
3. Run `npm run db:deploy` against the production database.
4. Seed the store and the demo activity with the [demo accounts runbook](docs/runbooks/demo-accounts.md).
5. Register your own account, then run `npm run admin:promote` with the production `DATABASE_URL`.

## Project structure

```
src/
  app/            Pages, Server Actions, and API routes (payment webhook, referral clicks, search, jobs)
  components/     Shared interface parts; shadcn/ui in components/ui
  lib/            Queries, auth setup and input validation
  proxy.ts        Sends logged-out visitors to the login page
  server/
    auth/         Session and permission checks
    domain/       Business rules without a database
    payments/     Payment provider interface and the simulated GCash
    services/     Orders, payments, earnings, payouts and referrals
prisma/           Schema and migrations
scripts/          Seed, demo activity and admin tools
tests/            unit/ and e2e/
```

## Documentation

The project was planned and built in sprints, and the documents are in the repository:
[charter](docs/01-project-charter.md), [requirements](docs/02-srs.md), [backlog](docs/03-product-backlog.md), [system design](docs/04-system-design.md), [UI design](docs/05-ui-design.md), [scrum guide](docs/06-scrum-guide.md) and [sprint notes](docs/sprints).
