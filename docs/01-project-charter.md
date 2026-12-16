# Project Charter: jcbstore

|                   |                                                              |
| ----------------- | ------------------------------------------------------------ |
| **Project**       | jcbstore — Multi-Merchant Marketplace with Affiliate Program |
| **Owner**         | Jether Bagor                                                 |
| **Type**          | Portfolio project                                            |
| **Methodology**   | Agile Scrum-lite (solo)                                      |
| **Start date**    | December 8, 2026                                             |
| **Target launch** | **January 15, 2027**                                         |
| **Version**       | 1.2                                                          |

---

## 1. Overview

jcbstore is a general online marketplace. **Merchants** sell their products, **customers** buy them and pay with **GCash**, and **affiliates** share referral links and earn a commission when someone buys through their link. **Admins** run the platform: they approve merchants and affiliates, manage categories, and handle payouts.

The affiliate program is **affiliate marketing, not MLM**: there are no downlines, no levels, no sign-up fees, and no rewards for recruiting. Commissions come only from referred product sales.

## 2. Purpose

- Show full-stack skills (Next.js, TypeScript, PostgreSQL) with a real, working marketplace for Fiverr gigs and job applications.
- Show software engineering practice: SDLC documentation, Scrum, testing, and QA.
- Show business-logic and security thinking: multi-party money split, referral attribution, payment webhooks, and fraud prevention.
- Built from scratch. No code, design, or structure is taken from any previous employer.

## 3. Objectives

1. Launch a working marketplace at `jcbstore.vercel.app` by **January 15, 2027**.
2. A customer can register, browse, add products from several merchants to one cart, and pay with GCash (simulated, no real money) end to end.
3. Each paid order is split correctly between merchant earnings, platform fee, and affiliate commission.
4. An affiliate's referral link correctly credits the commission for a referred order.
5. Lighthouse score of **90+** for Performance, Accessibility, Best Practices, and SEO on the store pages.
6. Automated tests cover the money-split logic and the main E2E flows (checkout, referral to commission).

## 4. Scope

### In scope (MVP)

**Customer**

- Register with email and password only; name is suggested from the email and editable
- Browse products by category, search, product detail page
- One cart with products from multiple merchants
- Checkout and pay with **GCash, simulated** (built-in test payment page; PayMongo can be added later)
- Order history with status per merchant

**Merchant**

- Apply as merchant with store details; admin approves
- Manage own products (create, edit, deactivate, stock)
- Set the affiliate commission rate per product
- View and fulfill own orders (mark as shipped, delivered)
- Earnings dashboard; request payout

**Affiliate**

- Apply as affiliate; admin approves
- Unique referral link (`?ref=CODE`), 30-day cookie, last-click attribution
- Dashboard: clicks, orders, conversion rate, pending/approved/paid earnings
- Request payout

**Admin**

- Approve or reject merchants and affiliates
- Manage categories; deactivate any product
- Set platform fee and default commission rate
- View all orders; refund an order (earnings and commissions are reversed)
- Review and mark merchant and affiliate payouts as paid

**Business rules**

- Money split per item: **merchant earning = item total − platform fee − affiliate commission**
- Earnings lifecycle: `PENDING` → `APPROVED` (7 days after delivery) → `PAID`, or `REVERSED` on refund
- An order is marked paid **only** after the payment provider confirms it (webhook)
- No commission on an affiliate's own orders (self-referral)
- All money calculated on the server and stored as integers (centavos)

### Out of scope (not in v1.0)

- Credit/debit cards and other payment methods (GCash only)
- Live payments and real money payouts (manual payouts marked by admin)
- Email notifications and password reset emails
- Product reviews, ratings, wishlists, and merchant ratings
- Shipping rates, couriers, and live tracking (merchant updates status manually)
- Partial refunds and refunds per merchant
- Discount codes and promotions
- Buyer–merchant chat
- Multi-currency, multi-language, mobile app
- Any multi-level or recruitment-based features (permanently out of scope)

New ideas during development go to a **"Future"** list in the Product Backlog, not into the current sprint.

## 5. Stakeholders and Roles

| Who                                    | Role                                                        |
| -------------------------------------- | ----------------------------------------------------------- |
| Jether Bagor                           | Product Owner, Scrum Master, Developer, QA                  |
| Claude Code (+ `ui-designer` subagent) | Development assistant, follows user stories and `CLAUDE.md` |
| Target viewers                         | Fiverr clients, recruiters, hiring managers                 |
| Demo users                             | Customer, Merchant, Affiliate, and Admin demo accounts      |

## 6. Tech Stack

- **Frontend/Backend:** Next.js 16 (App Router), React, TypeScript (strict)
- **UI:** Tailwind CSS, shadcn/ui
- **Database:** Neon PostgreSQL (via Vercel Marketplace), Prisma 7
- **Auth:** Better Auth
- **Payments:** simulated GCash behind a payment provider interface (PayMongo-ready)
- **Validation:** Zod
- **Quality:** ESLint, Prettier, Vitest, React Testing Library, Playwright, Husky, GitHub Actions
- **Hosting:** Vercel

## 7. Timeline

| Sprint     | Dates           | Goal                                                                                |
| ---------- | --------------- | ----------------------------------------------------------------------------------- |
| Sprint 0   | Dec 8 – Dec 10  | Setup and documentation                                                             |
| Sprint 1   | Dec 11 – Dec 17 | Auth, accounts, categories, merchant application, merchant product management       |
| Sprint 2   | Dec 18 – Dec 24 | Catalog, cart, simulated GCash checkout, payment webhook, orders split per merchant |
| Sprint 3   | Dec 25 – Dec 31 | Referral tracking, commissions, affiliate dashboard                                 |
| Sprint 4   | Jan 1 – Jan 7   | Merchant fulfillment and earnings, money split, payouts, admin tools                |
| Sprint 5   | Jan 8 – Jan 14  | Testing, security review, performance, polish                                       |
| **Launch** | **Jan 15**      | Demo accounts, README, portfolio entry                                              |

Sprints 3 and 4 fall on holidays. Plan lighter days on Dec 24–25 and Dec 31–Jan 1.

## 8. Assumptions

- About **30–40 hours per week** are available alongside the QA job.
- Claude Code does most of the implementation; Jether reviews, tests, and decides.
- Free tiers of Vercel and Neon are enough for a portfolio demo; payments are simulated, so no payment account is needed.
- Product data, images, merchants, and demo accounts are sample data.

## 9. Risks

| Risk                                                    | Impact                 | Mitigation                                                                                   |
| ------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------- |
| Marketplace adds complexity (split orders, money split) | Sprints slip           | Keep v1 rules simple: full-order refunds only, manual payouts                                |
| Scope creep                                             | Misses Jan 15          | Strict Out of Scope list; new ideas go to "Future"                                           |
| Payment webhook errors                                  | Orders not marked paid | Simulated GCash sends signed events through the same webhook handler; log all webhook events |
| Holidays and QA job reduce time                         | Sprints slip           | Lighter holiday days; cut "Should have" stories first                                        |
| Library changes (Next 16, Prisma 7, Better Auth)        | Setup errors           | Check latest docs with context7 before coding                                                |
| Money-split bugs                                        | Wrong earnings shown   | Unit tests for every money rule                                                              |
| AI-generated code not fully understood                  | Weak in interviews     | Review every diff; be able to explain each part                                              |
| Secrets leaked to GitHub                                | Security risk          | `.env*` in `.gitignore`; never paste secrets in chat                                         |

## 10. Success Criteria

The project is done when:

- [ ] All "Must have" user stories pass their acceptance criteria
- [ ] Live at `jcbstore.vercel.app` with Customer, Merchant, Affiliate, and Admin demo accounts
- [ ] GCash test payment → order paid → split per merchant works end to end
- [ ] Referral link → order → commission flow works end to end
- [ ] Lint, typecheck, and tests pass in CI
- [ ] Lighthouse 90+ on store pages
- [ ] README with features, screenshots, tech stack, and setup steps
- [ ] Added to the portfolio site with live link and GitHub link

## 11. Change Log

Rule: if scope is added, something of similar size is removed or the timeline is adjusted.

| Version | Date         | Change                                                                                                                                                                                            | Reason                                                                                                     |
| ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| 1.0     | Dec 8, 2026  | Initial charter                                                                                                                                                                                   | —                                                                                                          |
| 1.1     | Dec 8, 2026  | Added Merchant role (multi-merchant marketplace); payment changed from mock to GCash via PayMongo test mode; email-only registration; added Sprint 5; launch moved from Jan 8 to **Jan 15, 2027** | Product Owner decision: marketplace better shows real-world skills; GCash is the main local payment method |
| 1.2     | Dec 16, 2026 | Payments: simulated GCash instead of PayMongo test mode, behind a payment provider interface so PayMongo can be added later                                                                       | A PayMongo account that is not activated is deactivated after 30 days, which would break the demo          |

---

_Approved by: Jether Bagor — December 8, 2026_
