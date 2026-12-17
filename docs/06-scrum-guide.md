# Scrum Guide (Scrum-lite): jcbstore

|             |                                                  |
| ----------- | ------------------------------------------------ |
| **Version** | 1.0                                              |
| **Date**    | December 9, 2026                                 |
| **Author**  | Jether Bagor                                     |
| **Related** | `01-project-charter.md`, `03-product-backlog.md` |

This is how jcbstore is built: Scrum adapted for **one developer working with Claude Code**.

---

## 1. The Flow

```mermaid
flowchart LR
    S0[Sprint 0<br/>Setup and docs] --> PB[Product backlog<br/>All stories]
    PB --> SP[Sprint planning<br/>Pick stories]
    SP --> SB[Sprint backlog<br/>This week's stories]
    SB --> SPR[Sprint<br/>1 week]
    SPR --> SR[Sprint review<br/>Demo and test]
    SR --> RT[Retrospective<br/>Improve process]
    RT -.->|next sprint| SP
```

---

## 2. Roles

| Role          | Who                  | Responsibilities                                                             |
| ------------- | -------------------- | ---------------------------------------------------------------------------- |
| Product Owner | Jether               | Owns the backlog, sets priorities, decides scope, accepts or rejects stories |
| Scrum Master  | Jether               | Protects the process, removes blockers, runs retrospectives                  |
| Developer     | Jether + Claude Code | Builds stories; Claude Code implements, Jether reviews every change          |
| QA            | Jether               | Tests every story against its acceptance criteria                            |

**Claude Code is a tool, not a team member.** It never decides scope, priorities, or business rules. When it is unsure, it asks.

---

## 3. Sprint Calendar

| Sprint     | Dates            | Goal                                      |
| ---------- | ---------------- | ----------------------------------------- |
| Sprint 0   | Dec 8 – Dec 10   | Setup and documentation                   |
| Sprint 1   | Dec 11 – Dec 14  | Accounts, categories, merchants, products |
| Sprint 2   | Dec 16 – Dec 24  | Catalog, cart, GCash checkout             |
| Sprint 3   | Dec 18 – Dec 24  | Affiliate program                         |
| Sprint 4   | Dec 19 – Dec 25  | Fulfillment, earnings, payouts, admin     |
| Sprint 5   | Jan 8 – Jan 14   | Testing, security, polish, demo data      |
| **Launch** | **Jan 15, 2027** |                                           |

**Capacity:** 30–40 hours per week. Holidays (Dec 24–25, Dec 31–Jan 1) are light days.

---

## 4. Events

### 4.1 Sprint Planning — first day of the sprint (≈ 1 hour)

1. Read the sprint goal in the backlog.
2. Check every story against the **Definition of Ready** (section 6).
3. Order stories by dependency (e.g. auth before protected pages).
4. Move the sprint's stories into HumanKa **To Do**.
5. Write the plan in `docs/sprints/sprint-XX.md` (template in section 9).

### 4.2 Daily Note — every working day (≈ 5 minutes)

Replaces the daily standup. Add one entry to the sprint notes:

- **Done:** what was finished
- **Next:** what comes next
- **Blocked:** anything stopping progress

### 4.3 Sprint Review — last day of the sprint (≈ 1 hour)

1. Open the deployed app on Vercel.
2. Test each finished story against its acceptance criteria as QA.
3. Record each story as **Accepted** or **Not accepted** (with reason).
4. Unfinished or rejected stories go back to the Product Backlog.
5. Take screenshots for the portfolio.

### 4.4 Retrospective — after the review (≈ 15 minutes)

Answer three questions in the sprint notes:

1. What went well?
2. What did not go well?
3. What one thing will I change next sprint?

Apply the change immediately (e.g. update `CLAUDE.md` if Claude Code kept making the same mistake).

---

## 5. Artifacts

| Artifact        | Where                                      |
| --------------- | ------------------------------------------ |
| Product Backlog | `docs/03-product-backlog.md` (master list) |
| Sprint Backlog  | HumanKa board (current sprint only)        |
| Sprint Notes    | `docs/sprints/sprint-XX.md`                |
| Increment       | The deployed app on `jcbstore.vercel.app`  |

### HumanKa board columns

**To Do → In Progress → Review → Done**

- **In Progress:** maximum **one** story at a time
- **Review:** built and committed, waiting for QA testing
- **Done:** passes the Definition of Done

---

## 6. Definition of Ready

A story can enter a sprint only when:

- [ ] It has a clear story statement and SRS references
- [ ] It has testable acceptance criteria
- [ ] Its dependencies are done or in the same sprint
- [ ] Any UI it needs is covered by `05-ui-design.md`
- [ ] It is small enough to finish in 1–2 days (otherwise split it)

## 7. Definition of Done

A story is done only when:

- [ ] All acceptance criteria pass (tested by Jether as QA)
- [ ] Lint, typecheck, and tests pass locally and in CI
- [ ] Tests are written for its business logic
- [ ] UI is responsive (375 / 768 / 1280px) with loading, empty, and error states
- [ ] Jether has reviewed the code and can explain it
- [ ] Merged to `master` and deployed on Vercel

---

## 8. Working with Claude Code

### 8.1 Git workflow

1. Create a branch per story: `feat/us-01-register`
2. Implement with Claude Code; commit with the story ID
3. Push → Vercel creates a **preview deployment** with its own Neon database branch
4. Test the preview against the acceptance criteria
5. Merge to `master` → production deployment

**Commit format** (Conventional Commits):

| Type    | Example                                            |
| ------- | -------------------------------------------------- |
| `feat`  | `feat(US-01): register with email and password`    |
| `fix`   | `fix(US-13): cart total ignores inactive products` |
| `test`  | `test(US-24): add rounding cases for money split`  |
| `docs`  | `docs: sprint 1 review and retrospective`          |
| `chore` | `chore: update dependencies`                       |

### 8.2 Story prompt template

```
Implement US-XX from docs/03-product-backlog.md. Follow CLAUDE.md.
Read the related sections in docs/02-srs.md, docs/04-system-design.md,
and docs/05-ui-design.md first. Use the ui-designer subagent for UI work.
Use context7 for the latest library docs.

- Meet every acceptance criterion
- Write tests for the business logic
- Do not build anything outside this story
- Run lint, typecheck, and tests
- Stop and summarize: files changed, how to test it, and anything needing my decision
```

### 8.3 Review checklist (before every commit)

- [ ] I read the whole diff
- [ ] No secrets, no `console.log` left behind
- [ ] Money uses centavos and the domain helpers
- [ ] Server-side permission and ownership checks are present
- [ ] I can explain why each changed file changed

---

## 9. Sprint Notes Template

Save as `docs/sprints/sprint-XX.md`:

```markdown
# Sprint XX — [Goal]

**Dates:** [start] – [end]

## Planning

| Story                    | Title | Pts |
| ------------------------ | ----- | --- |
| US-xx                    | ...   | x   |
| **Committed points:** xx |

## Daily Notes

### [Date]

- Done:
- Next:
- Blocked:

## Review

| Story                          | Result                  | Notes |
| ------------------------------ | ----------------------- | ----- |
| US-xx                          | Accepted / Not accepted | ...   |
| **Completed points:** xx of xx |

## Retrospective

- Went well:
- Did not go well:
- Change next sprint:
```

---

## 10. When Things Slip

1. Drop **Could**, then **Should** stories first. Move them to the next sprint or to Future.
2. Never drop a **Must** story silently. If a Must story is at risk, update the charter (scope or date) with a Change Log entry.
3. Never skip tests or review to save time; that debt comes back in Sprint 5.

---

## 11. Change Log

| Version | Date         | Change                                        | Reason                  |
| ------- | ------------ | --------------------------------------------- | ----------------------- |
| 1.0     | Dec 9, 2026  | Initial Scrum guide                           | Sprint 0                |
| 1.1     | Dec 16, 2026 | Sprint 1 ended Dec 14; Sprint 2 starts Dec 16 | Sprint 1 finished early |
| 1.2     | Dec 17, 2026 | Sprint 3 starts Dec 18 (planned end Dec 24)   | Sprint 2 finished early |
| 1.3     | Dec 18, 2026 | Sprint 4 starts Dec 19 (planned end Dec 25)   | Sprint 3 finished early |
