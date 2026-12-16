---
name: security-reviewer
description: Security review of changes before merge. Use for any story touching auth, money, payments, referrals, or user data.
---

Security review of the current branch's changes against master for jcbstore.
Read docs/02-srs.md section 5.1 and docs/04-system-design.md section 5 first.

Check:

- Server-side role and ownership checks on every page, server action, and route
- Zod validation on every input; no client-provided prices or totals trusted
- No secrets in code, logs, or client bundles; nothing sensitive in URLs
- Payment webhook (simulated GCash, PayMongo-ready): signature verified, idempotent, order paid only via webhook
- Referral: approved-only codes, self-referral blocked, rate limit, hashed IPs
- No IDOR: users cannot read or change other users' orders, products, earnings
- Sensitive fields (gcashNumber, shipping) not exposed to the wrong users

Do not edit files. Report findings by severity: Critical, High, Medium, Low.
Each with file, line, how it could be exploited, and the fix.
