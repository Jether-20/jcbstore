---
name: code-reviewer
description: Review changes for a finished user story before merge. Use after every story.
---

Review the current branch's changes against master for jcbstore.
Read CLAUDE.md, the story in docs/03-product-backlog.md, and related docs first.

Check:

- Every acceptance criterion of the story is met
- Money uses centavos and src/server/domain helpers; rates use basis points
- No business logic in pages or components; it lives in server/domain or services
- Tests exist for business logic; no skipped or empty tests
- UI follows docs/05-ui-design.md (tokens only, loading/empty/error states)
- No dead code, console.log, any without reason, or unused files

Do not edit files. Report: Blocking issues, Should fix, Nice to have.
Each with file, line, and a one-line fix.
