# Sprint 03 — Affiliate Program

**Dates:** December 18 – December 24, 2026
**Goal:** Affiliates can share links, and referred paid orders create correct commissions.

## Planning

Stories in build order:

| Story                                        | Title                                                  | Pts | Depends on                  |
| -------------------------------------------- | ------------------------------------------------------ | --- | --------------------------- |
| TS-15                                        | Replace the legacy affiliate schema with design tables | 3   | —                           |
| US-20                                        | Customer applies as affiliate                          | 2   | TS-15                       |
| US-21                                        | Admin approves, rejects, or suspends affiliates        | 2   | US-20                       |
| US-22                                        | Affiliate gets a referral code and copyable links      | 2   | US-21                       |
| US-23                                        | Track referral clicks with a 30-day cookie             | 3   | US-21, `REFERRAL_HASH_SALT` |
| US-26                                        | Count one click per visitor per day (Should)           | 1   | US-23                       |
| US-24                                        | Money split and commission on paid orders              | 8   | TS-15, US-23                |
| US-25                                        | Affiliate dashboard                                    | 5   | US-22, US-24                |
| **Committed points:** 26 (25 Must, 1 Should) |

If the sprint runs late, US-26 moves to a later sprint first.

### Decisions (December 17)

| Decision                                                                                                    | Reason                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Sprint 3 starts December 18 instead of December 25                                                          | Sprint 2 finished seven days early                                                                 |
| New TS-15 replaces the legacy affiliate schema before any affiliate story                                   | Clean, reviewable PR, like TS-14 in Sprint 2; `MerchantEarning` and `Commission` move here         |
| Referral codes look like `MARIA01`: first name in capitals + lowest free two-digit number, made on approval | Easy to say and remember; matches docs/04 and the seed data                                        |
| Customers and merchants may apply as affiliates; admins never                                               | docs/05 already plans a role switch for users who are both                                         |
| No commission on items of a merchant owned by the referring affiliate                                       | The merchant would pay the commission to themselves                                                |
| Referral links use `?ref=CODE` only; the legacy `/r/CODE` route is removed                                  | Matches FR-AFF-04; one entry point to secure and test                                              |
| US-24 stays one 8-point story                                                                               | Like US-16 in Sprint 2; one security review covers checkout and webhook together                   |
| `?ref=` is removed from the address bar after it is sent                                                    | A reload or a copied link does not count again                                                     |
| At most 20 recorded clicks per visitor per day across all affiliates (US-23)                                | Simple rate limit stored in the database, no extra service                                         |
| A commission covers one merchant order; the dashboard shows its first product and "+ N more"                | Commissions are one per merchant order (docs/04 3.3)                                               |
| QA every story on its Vercel preview; delete its `preview/*` Neon branch after merge                        | Sprint 2 retro: the Neon free plan allows 10 branches; `main`, `dev` and `backup-before-seed` stay |
| Stop by 3 AM; write the stop time in each daily note                                                        | Sprint 0, 1 and 2 retros                                                                           |

### Setup before US-23

1. `REFERRAL_HASH_SALT` (32+ random characters) in Vercel (Production, Preview, Development) and `.env.local`

### Carried over from Sprint 2 (not in this sprint)

- Unpaid `PENDING` orders never expire
- Payment webhook: no rate limit and no IP in logs; a real provider needs its own secret
- 13 files fail `prettier --check` on `master`; CI does not run Prettier or e2e tests

## Daily Notes

**December 18: security review of US-23, US-24 and US-26.** No Critical or High findings. Fixed on the US-24 branch: a per-IP cap of 100 recorded clicks a day (a script can change its user agent), a tried instead of waited-for advisory lock (a burst of clicks cannot fill the database pool), a 32-character minimum for `REFERRAL_HASH_SALT`, only a clash on `webhook_events` counts as a duplicate payment event (any other is stored FAILED and retried), and `jcb_ref` is deleted on logout (shared browsers). Accepted: the click endpoint's cookie shows which codes are approved (codes are shared anyway; setting it for any code would break "an invalid code never replaces a valid one").

Deferred to Sprint 4:

- Admin settings (FR-ADM-05) must require platform fee + highest commission rate ≤ 100%, or merchant earnings go negative and payments fail.
- The 30-day window is kept only by the cookie's lifetime; a signed cookie with the click time would let the server check it after `attributionDays` changes.
- Self-referral through a second account cannot be blocked by design; flag orders whose shipping details or visitor hash match the affiliate's when approving commissions.
- Add `Content-Security-Policy: frame-ancestors 'self'` (clickjacking, cookie stuffing in frames).
- Show `landingPath` on the affiliate stats page as plain text only.

## Review

## Retrospective
