# Sprint 01 — Accounts, Categories, Merchants

**Dates:** December 11 – December 17, 2026 (finished December 14)
**Goal:** Users can register and log in, apply as merchant, and approved merchants can manage their products.

## Planning

| Story                    | Title                                                             | Pts |
| ------------------------ | ----------------------------------------------------------------- | --- |
| US-01                    | Register with email and password                                  | 3   |
| US-02                    | Log in and log out                                                | 2   |
| US-03                    | Edit my name in my profile                                        | 1   |
| US-03a                   | Personal information in my profile (added Dec 12)                 | 2   |
| US-03b                   | Profile picture (added Dec 12)                                    | 3   |
| US-04                    | Role and profile-based route protection                           | 3   |
| US-05                    | Admin manages categories                                          | 2   |
| US-06                    | Customer applies as merchant                                      | 2   |
| US-07                    | Admin approves, rejects, or suspends merchants                    | 3   |
| US-08                    | Merchant creates, edits, and deactivates own products             | 5   |
| US-09                    | Seed data: accounts, merchants, categories, 45 products, settings | 3   |
| **Committed points:** 29 |

The sprint started with 9 Must stories (24 points). US-03a and US-03b (Should, 5 points) were added on December 12.

## Review

| Story                          | Result   | Notes                                                    |
| ------------------------------ | -------- | -------------------------------------------------------- |
| US-01                          | Accepted | PR #20                                                   |
| US-02                          | Accepted | PR #21                                                   |
| US-03                          | Accepted | PR #23                                                   |
| US-03a                         | Accepted | PR #24                                                   |
| US-03b                         | Accepted | PR #30; uploads in production need the Vercel Blob store |
| US-04                          | Accepted | PR #22                                                   |
| US-05                          | Accepted | PR #25                                                   |
| US-06                          | Accepted | PR #26                                                   |
| US-07                          | Accepted | PR #27                                                   |
| US-08                          | Accepted | PR #28; uploads in production need the Vercel Blob store |
| US-09                          | Accepted | PR #29; production seeded December 14                    |
| **Completed points:** 29 of 29 |

**Sprint goal met:** yes, three days early.

**Open items carried into Sprint 2:**

- Production Vercel Blob store: create a public store, connect it to all environments, redeploy, and test an upload
- Delete the Neon branch `backup-before-seed` once the live site is confirmed fine
- Local `SEED_DEMO_PASSWORD` no longer matches the dev merchant accounts, so `tests/e2e/seed.spec.ts` fails locally

## Retrospective

- **Went well:**
  - Fast delivery: all stories merged in 4 of 7 days
  - Debugging through logs (Vercel and server logs) found root causes quickly instead of guessing
  - Right-sized planning: each story was clarified before building, and changes were recorded in the backlog change log
- **Did not go well:**
  - Stories were merged without testing them on the Vercel preview first; some problems showed up only in production
  - Fatigue from long sessions; the Sprint 0 rule "stop working by 3 AM" was not tracked
- **Change next sprint:**
  - QA every story on its Vercel preview deployment against the acceptance criteria before merging
  - Manage fatigue: stop by 3 AM and record the stop time in each daily note, so the rule can be checked at the next retro
