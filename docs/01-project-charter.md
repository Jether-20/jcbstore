# Project Charter: jcbstore

| | |
|---|---|
| **Project** | jcbstore — General Store with Affiliate Program |
| **Owner** | Jether Bagor |
| **Type** | Portfolio project |
| **Methodology** | Agile Scrum-lite (solo) |
| **Start date** | December 8, 2026 |
| **Target launch** | **January 8, 2027** |
| **Version** | 1.0 |

---

## 1. Overview

jcbstore is a general online store with a built-in **single-tier affiliate program**. Customers browse and buy products. Affiliates share referral links and earn a commission when someone buys through their link. Admins manage products, affiliates, commissions, and payouts.

This is **affiliate marketing, not MLM**: there are no downlines, no levels, no sign-up fees, and no rewards for recruiting. Commissions come only from referred product sales.

## 2. Purpose

- Show full-stack skills (Next.js, TypeScript, PostgreSQL) with a real, working e-commerce system for Fiverr gigs and job applications.
- Show software engineering practice: SDLC documentation, Scrum, testing, and QA.
- Show business-logic and security thinking: referral attribution, commission lifecycle, and fraud prevention.
- Built from scratch. No code, design, or structure is taken from any previous employer.

## 3. Objectives

1. Launch a working store at `jcbstore.vercel.app` by **January 8, 2027**.
2. A customer can register, browse, add to cart, and place an order end to end.
3. An affiliate's referral link correctly credits the commission for a referred order.
4. Lighthouse score of **90+** for Performance, Accessibility, Best Practices, and SEO on the store pages.
5. Automated tests cover the commission logic and the main E2E flows (checkout, referral to commission).

## 4. Scope

### In scope (MVP)

**Customer**
- Register, log in, log out
- Browse products by category, search, product detail page
- Cart and checkout with **mock payment**
- Order history

**Affiliate**
- Apply as affiliate; admin approves
- Unique referral link (`?ref=CODE`), 30-day cookie, last-click attribution
- Dashboard: clicks, orders, conversion rate, pending/approved/paid earnings
- Request payout

**Admin**
- Product and category management (CRUD)
- Approve or reject affiliates
- Set commission rate (global and per product)
- Review commissions; mark payouts as paid
- View orders; mark an order as refunded (commission is reversed)

**Business rules**
- Commission lifecycle: `PENDING` → `APPROVED` (after return window) → `PAID`, or `REVERSED` on refund
- No commission on an affiliate's own orders (self-referral)
- Commission is always calculated on the server
- All money stored as integers (centavos)

### Out of scope (not in v1.0)

- Real payment processing (Stripe/PayMongo live mode)
- Real money payouts to affiliates
- Email notifications and password reset emails
- Product reviews, ratings, and wishlists
- Shipping rates, couriers, and order tracking
- Discount codes and promotions
- Multi-vendor sellers, multi-currency, multi-language
- Mobile app
- Any multi-level or recruitment-based features (permanently out of scope)

New ideas during development go to a **"Future"** list in the Product Backlog, not into the current sprint.

## 5. Stakeholders and Roles

| Who | Role |
|---|---|
| Jether Bagor | Product Owner, Scrum Master, Developer, QA |
| Claude Code (+ `ui-designer` subagent) | Development assistant, follows user stories and `CLAUDE.md` |
| Target viewers | Fiverr clients, recruiters, hiring managers |
| Demo users | Customer, Affiliate, and Admin demo accounts |

## 6. Tech Stack

- **Frontend/Backend:** Next.js 16 (App Router), React, TypeScript (strict)
- **UI:** Tailwind CSS, shadcn/ui
- **Database:** Neon PostgreSQL (via Vercel Marketplace), Prisma 7
- **Auth:** Better Auth
- **Validation:** Zod
- **Quality:** ESLint, Prettier, Vitest, React Testing Library, Playwright, Husky, GitHub Actions
- **Hosting:** Vercel

## 7. Timeline

| Sprint | Dates | Goal |
|---|---|---|
| Sprint 0 | Dec 8 – Dec 10 | Setup and documentation |
| Sprint 1 | Dec 11 – Dec 17 | Auth, roles, products, categories, admin product CRUD |
| Sprint 2 | Dec 18 – Dec 24 | Cart, mock checkout, orders, order history |
| Sprint 3 | Dec 25 – Dec 31 | Referral tracking, commissions, affiliate dashboard |
| Sprint 4 | Jan 1 – Jan 7 | Admin affiliate/commission/payout tools, testing, security review, polish |
| **Launch** | **Jan 8** | Demo accounts, README, portfolio entry |

Sprint 3 and Sprint 4 fall on holidays. Plan lighter days on Dec 24–25 and Dec 31–Jan 1.

## 8. Assumptions

- About **30–40 hours per week** are available alongside the QA job.
- Claude Code does most of the implementation; Jether reviews, tests, and decides.
- Free tiers of Vercel and Neon are enough for a portfolio demo.
- Product data and images are sample data (placeholder or royalty-free images).

## 9. Risks

| Risk | Impact | Mitigation |
|---|---|---|
| Scope creep | Misses Jan 8 | Strict Out of Scope list; new ideas go to "Future" |
| Holidays and QA job reduce time | Sprints slip | Lighter holiday days; cut "should have" stories first |
| Library changes (Next 16, Prisma 7, Better Auth) | Setup errors | Check latest docs with context7 before coding |
| Commission logic bugs | Wrong earnings shown | Unit tests for every commission rule |
| AI-generated code not fully understood | Weak in interviews | Review every diff; be able to explain each part |
| Secrets leaked to GitHub | Security risk | `.env*` in `.gitignore`; never paste secrets in chat |

## 10. Success Criteria

The project is done when:

- [ ] All "Must have" user stories pass their acceptance criteria
- [ ] Live at `jcbstore.vercel.app` with Customer, Affiliate, and Admin demo accounts
- [ ] Referral link → order → commission flow works end to end
- [ ] Lint, typecheck, and tests pass in CI
- [ ] Lighthouse 90+ on store pages
- [ ] README with features, screenshots, tech stack, and setup steps
- [ ] Added to the portfolio site with live link and GitHub link

---

*Approved by: Jether Bagor — December 8, 2026*
