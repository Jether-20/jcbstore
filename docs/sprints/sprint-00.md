# Sprint 00 — Setup and Documentation

**Dates:** December 8 – December 10, 2026
**Goal:** Prepare everything needed to start building: infrastructure, documentation, tooling, and assets.

## Planning

| Story                    | Title                                                                         | Pts |
| ------------------------ | ----------------------------------------------------------------------------- | --- |
| TS-01                    | Project setup (Next.js 16, TypeScript, Tailwind, shadcn/ui, ESLint, Prettier) | 2   |
| TS-02                    | Neon + Prisma connection, first migration                                     | 2   |
| TS-03                    | Better Auth setup                                                             | 2   |
| TS-04                    | Quality tooling (Vitest, Playwright, Husky, lint-staged, CI)                  | 3   |
| TS-05                    | `CLAUDE.md`, `.env.example`, `ui-designer` subagent                           | 1   |
| TS-06                    | Docs: charter, SRS, backlog, system design, UI design, Scrum guide            | 5   |
| **Committed points:** 15 |

## Daily Notes

### Dec 8

- Done: GitHub repo; Vercel project; Neon database connected (Preview branching on, Production off, `DATABASE` prefix); first production deploy; fixed server error caused by missing Better Auth env vars; installed frontend-design and context7 plugins; created `ui-designer` subagent; Project Charter v1.0 → v1.1; SRS v1.0 → v1.1
- Next: Product Backlog
- Blocked: —

### Dec 9

- Done: Product Backlog v1.0 → v1.1; System Design v1.0 → v1.1 (IDs changed to UUID v7); UI Design v1.0 → v1.1 (Refactoring UI, warm café palette, split hero); Scrum Guide; Seed Data spec; product images for 5 merchants; hero image
- Next: Sprint 0 leftovers (TS-04, TS-05, UUID switch, image optimization)
- Blocked: —

### Dec 10

- Done: TS-05 (`CLAUDE.md`, `.env.example`); UUID v7 switch; TS-04 quality tooling and CI; image optimization; added `code-reviewer` and `security-reviewer` subagents; installed Security Guidance plugin; fixed CI failure caused by out-of-sync `package-lock.json` (first PR workflow)
- Done (afternoon): fixed red CI on `master` — ESLint 10 → 9 peer conflict with `eslint-config-next`, added Next.js `typegen` before `tsc`, pinned Node with `.nvmrc`; cleaned up Neon (branch limit 10/10 reached by old preview branches) and GitHub merged branches; created Neon `dev` branch for localhost; `.env` → `.env.local` as the single source of local secrets; `prisma.config.ts` loads `.env.local` via `@next/env` and uses the unpooled URL for migrations
- Next: Sprint 1 planning (Dec 11)
- Blocked: —

## Key Decisions

| Decision                                                                      | Reason                                                                   |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| Affiliate marketing, single tier (not MLM)                                    | Clear, ethical business model; no recruitment rewards                    |
| Added Merchant role (multi-merchant marketplace)                              | Shows more real-world skills; launch moved Jan 8 → **Jan 15**            |
| GCash via PayMongo test mode                                                  | Main local payment method; free to integrate in test mode                |
| Email + password registration; name suggested from email                      | Faster sign-up                                                           |
| Better Auth instead of Auth.js                                                | Auth.js team joined Better Auth; recommended for new projects            |
| Money in centavos, rates in basis points                                      | No floating-point errors in money math                                   |
| UUID v7 for IDs                                                               | Standard format, native PostgreSQL type, time-ordered                    |
| 5 merchants + Lola Nena's as pending application                              | Enough products for v1.0; pending merchant is useful for admin demo      |
| Split hero with AI-generated portrait image                                   | Matches the palette exactly                                              |
| Custom `code-reviewer` + `security-reviewer` subagents, run before every push | Fast delivery without losing quality; reviewers know jcbstore rules      |
| Keep Jan 15 as the commitment, execute as fast as possible                    | Underpromise, overdeliver; finishing early pulls the next sprint forward |
| Separate Neon `dev` branch for localhost                                      | Local testing never touches production data                              |
| Never merge with a red check                                                  | Red checks hid three problems (ESLint, types, Neon limit)                |

## Review

| Story                          | Result   | Notes                      |
| ------------------------------ | -------- | -------------------------- |
| TS-01                          | Accepted |                            |
| TS-02                          | Accepted |                            |
| TS-03                          | Accepted |                            |
| TS-04                          | Accepted | CI green on GitHub Actions |
| TS-05                          | Accepted |                            |
| TS-06                          | Accepted | 6 docs + seed data spec    |
| **Completed points:** 15 of 15 |

## Retrospective

- **Went well:**
  - Planned the whole project before coding, so every story is clear
  - Finished Sprint 0 within the planned 3 days
  - Learned a new workflow: branches, pull requests, CI, and building subagents
- **Did not go well:**
  - Worked until 2–3 AM every night
  - Scope changed a lot (Merchant, GCash) in the middle of documentation
  - CI failed because of an out-of-sync lock file I did not notice
  - Some failed attempts cost thousands of tokens
  - Ignored a red CI check overnight, thinking it was normal; it hid three separate problems
  - Put real connection strings in `.env.example` by mistake (caught before commit)
- **Change next sprint:**
  - Stop working by 3 AM
  - Research and clarify every listed requirement before building
  - Test all possible edge cases where possible
  - Avoid overengineering
