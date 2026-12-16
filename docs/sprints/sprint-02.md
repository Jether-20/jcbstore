# Sprint 02 — Catalog, Cart, GCash Checkout

**Dates:** December 16 – December 24, 2026
**Goal:** A customer can find products, add from several merchants to one cart, and pay with GCash (test mode).

## Planning

Stories in build order:

| Story                                        | Title                                                                  | Pts | Depends on                      |
| -------------------------------------------- | ---------------------------------------------------------------------- | --- | ------------------------------- |
| TS-14                                        | Replace the legacy order schema with the design tables                 | 3   | —                               |
| US-10                                        | Browse product list with category filter and pagination                | 3   | US-09                           |
| US-18                                        | Sort products by newest and price (Should)                             | 1   | US-10                           |
| US-11                                        | Search products by name                                                | 2   | US-10                           |
| US-12                                        | View product detail page                                               | 2   | US-10                           |
| US-13                                        | Cart with items from many merchants                                    | 5   | TS-14, US-12                    |
| US-19                                        | Guest cart moves to account on login (Should)                          | 2   | US-13                           |
| US-14                                        | Checkout creates order and merchant orders                             | 5   | TS-14, US-13                    |
| US-15                                        | Pay with GCash (simulated)                                             | 5   | US-14                           |
| US-16                                        | Payment webhook confirms payment                                       | 8   | US-15, `PAYMENT_WEBHOOK_SECRET` |
| US-17                                        | Order history and order detail                                         | 3   | US-14 (paid status from US-16)  |
| US-11b                                       | Smart search: typos, more fields, relevance, live suggestions (Should) | 5   | US-11                           |
| **Committed points:** 44 (36 Must, 8 Should) |

If the sprint runs late, US-11b and US-19 move to a later sprint first (US-18 is done).

### Decisions (December 16)

| Decision                                                                                                                  | Reason                                                                                                             |
| ------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| New TS-14 replaces the legacy order schema before any cart or checkout story                                              | Clean, reviewable PR; later stories build on the design tables                                                     |
| Legacy `/products`, `/products/[slug]`, `/cart`, `/orders/[id]` pages are rebuilt                                         | They do not follow the UI design, and the legacy checkout skips payment                                            |
| Webhook builds stock, `PAID`, locked values, `TO_SHIP`; earnings and commissions in US-24                                 | Matches the backlog; keeps US-16 focused                                                                           |
| `Order.affiliateId` points to `AffiliateProfile` now; legacy `Affiliate` removed in Sprint 3                              | Smallest change that keeps the order table final                                                                   |
| Guest cart in a cookie                                                                                                    | The server can compute guest totals and stock (FR-ORD-08)                                                          |
| No cleanup job for unpaid `PENDING` orders                                                                                | They hold no stock; failed and expired events still cancel orders                                                  |
| Webhooks tested locally, on previews and in production (simulated GCash delivers events in-process)                       | No tunnel or payment account needed; previews can be QA'd end to end                                               |
| QA every story on its Vercel preview before merging                                                                       | Sprint 1 retro                                                                                                     |
| US-11b smart search added after US-11 as a Should story; AI search left for later                                         | Product Owner wants intelligent search; Must stories (cart, GCash) come first                                      |
| Stop by 3 AM; write the stop time in each daily note                                                                      | Sprint 0 and Sprint 1 retros                                                                                       |
| US-13: at most 30 different products per cart (and 10 units per product)                                                  | Keeps the guest cart cookie under 4 KB; can change in version 2                                                    |
| US-13: a guest cart is not shown while logged in until US-19                                                              | US-19 moves it to the account; it is kept, not lost                                                                |
| US-19: written acceptance criteria; a product in both carts gets both quantities added (within stock and 10)              | The backlog had none; adding keeps everything the shopper picked                                                   |
| US-14: the button says "Place order" and the result page says the order waits for payment                                 | GCash comes with US-15, which renames the button to "Pay with GCash"                                               |
| US-14: checkout is refused if the total changed since the page opened                                                     | The customer never orders at a total they did not see                                                              |
| US-14: checkout is refused while the cart has out-of-stock items or the buyer's own products                              | The customer removes them in the cart first, so the order matches what they see                                    |
| Simulated GCash instead of PayMongo, behind a `PaymentProvider` interface                                                 | An unactivated PayMongo account is deactivated after 30 days and would break the demo; PayMongo can be added later |
| US-16: if stock ran out before payment, nothing changes; the event is stored `FAILED` and logged                          | Flagging for admin refund (FR-ORD-11, Should) needs the admin refund story                                         |
| US-16: only the bought products leave the cart after payment                                                              | Products added while paying stay in the cart                                                                       |
| US-16: same `PAYMENT_WEBHOOK_SECRET` locally and in Vercel                                                                | Product Owner choice; acceptable for a demo with simulated payments                                                |
| US-16 security review: fixed the amount check, provider check, retries, lock order, product re-check and body limit       | One Medium and five Low findings; no Critical or High                                                              |
| Left for later: expiry of unpaid `PENDING` orders, webhook rate limit and IP in logs, a separate secret per real provider | Not needed while payments are simulated (docs/04 4.1)                                                              |
| US-17: order URLs use the order number (`/account/orders/JCB-…`); 10 orders per page                                      | Readable links; ownership is checked on every request                                                              |
| US-17: no "Pay now" for a `PENDING` order in the history                                                                  | Not in the acceptance criteria; the customer can check out again from the cart                                     |
| US-11b grows from 3 to 5 points: live suggestions under the search box while typing (Dec 17)                              | Product Owner wants products to show before the search is submitted; added mid-sprint with 10 of 12 stories done   |
| US-11b: typo matching only for words of 4+ letters; the description matches only as written                               | Short words and long descriptions gave too many loose matches                                                      |
| US-11b: "Best match" is the default sort while searching and is offered only then                                         | Relevance means nothing without a search                                                                           |
| US-13: Checkout button stays disabled until US-14                                                                         | Checkout is built in US-14                                                                                         |

### Setup before US-16

1. `PAYMENT_WEBHOOK_SECRET` (32+ random characters) in Vercel (Production, Preview, Development) and `.env.local`

## Daily Notes

### Dec 16

- Done: Sprint 1 notes; Sprint 2 planning and decisions; moved `sprint-00.md` into `docs/sprints/`; TS-14 (PR #32); US-10 (PR #33); US-18 (PR #34); Vercel Functions moved to `sin1` next to the database (PR #35); Prisma CLI on the unpooled URL and `sslmode=verify-full` (PR #36); US-11 (PR #37); US-11b added to the backlog (PR #38); US-12 (PR #39); `npm run demo:reset-passwords` and new production demo passwords (PR #40); demo accounts runbook (PR #41). 5 of 12 stories done, 11 points.
- Next: US-13 (cart)
- Blocked: — (the US-12 preview failed once because the Neon free plan's 10 branches were full; deleting old preview branches fixed it)
- Stopped at: 3:20 AM, past the 3 AM limit from the Sprint 0 retro

### Dec 17

- Done: US-13 cart (PR #43); US-19 guest cart merge (PR #44); footer note removed (PR #45); US-14 checkout (PR #46); US-15 simulated GCash (PR #47) and result-page spinner fix (PR #48); US-16 payment webhook with security-review fixes (PR #49); US-17 order history (PR #50); US-11b smart search with live suggestions (PR #51). 12 of 12 stories done, 44 points.
- Next: Sprint 2 review and retrospective, then Sprint 3 planning
- Blocked: —
- Stopped at: 4:00 AM, past the 3 AM limit

## Review

| Story                          | Result   | Notes                                                                                    |
| ------------------------------ | -------- | ---------------------------------------------------------------------------------------- |
| TS-14                          | Accepted | PR #32                                                                                   |
| US-10                          | Accepted | PR #33                                                                                   |
| US-18                          | Accepted | PR #34                                                                                   |
| US-11                          | Accepted | PR #37                                                                                   |
| US-12                          | Accepted | PR #39                                                                                   |
| US-13                          | Accepted | PR #43                                                                                   |
| US-19                          | Accepted | PR #44                                                                                   |
| US-14                          | Accepted | PR #46                                                                                   |
| US-15                          | Accepted | PR #47, spinner fix PR #48; simulated GCash instead of PayMongo (Product Owner decision) |
| US-16                          | Accepted | PR #49; security review: one Medium and five Low findings, all fixed before merge        |
| US-17                          | Accepted | PR #50                                                                                   |
| US-11b                         | Accepted | PR #51; grew from 3 to 5 points mid-sprint (live suggestions)                            |
| **Completed points:** 44 of 44 |

**Sprint goal met:** yes, on December 17 at 1:50 AM, seven days early (planned end: December 24).

**Open items carried into Sprint 3:**

- Unpaid `PENDING` orders never expire (no cleanup job yet)
- Payment webhook: no rate limit and no IP in logs; a real provider needs its own secret
- A real payment provider (PayMongo) can be added behind `PaymentProvider` later
- 13 files fail `prettier --check` on `master` (mostly generated shadcn/ui files); CI does not run Prettier

## Retrospective

- **Went well:**
  - All 12 stories, including both Should stories, merged in 2 days
  - Every story was QA'd on its Vercel preview before merging (the change from the Sprint 1 retro)
  - The payment work got a security review before merge; its findings were fixed and tested on the same branch
  - Scope changes were decided and written down when they happened (simulated GCash, live suggestions)
- **Did not go well:**
  - Worked past the 3 AM limit both days: stopped at 3:20 AM and 4:00 AM
  - An e2e test (`merchant-products.spec.ts`) had been failing since US-12 without anyone noticing, because CI runs only unit tests
  - The Neon free plan's 10-branch limit blocked one preview deployment
- **Change next sprint:**
  - Get to know the tools better: Vercel environment variables and the other dashboard pages the project depends on, and Neon (running queries in the SQL editor, deleting old branches)
- **What I learned:**
  - Webhook idempotency: store each event id in the same transaction as its effects, so a repeated or concurrent delivery changes nothing
  - Smart search with `pg_trgm`: trigram similarity finds products despite typos, and a GIN index keeps it fast
  - Running migrations and seeding data in production safely
  - A separate Neon dev branch makes testing worry-free: production data is never touched
