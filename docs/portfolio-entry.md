# Portfolio entry

Text to copy to the portfolio site (TS-11). Images are in [`screenshots/`](screenshots).

**Title:** JCBSTORE: multi-merchant marketplace with an affiliate program

**Short text:** A full-stack marketplace where merchants sell, customers pay for several stores in one checkout, and affiliates earn a commission on the sales they refer.

**Description:**

JCBSTORE has four roles: customer, merchant, affiliate and admin. One GCash payment (simulated, no real money) is split between the merchants, the platform and the affiliate, to the centavo. An order counts as paid only after a signed payment event reaches the server, and a refund reverses every earning that came from it.

I planned it with a charter, requirements and a system design, then built it in sprints. GitHub Actions runs 1,100 unit tests and the end-to-end tests on every pull request.

**What it shows:**

- Money logic in whole centavos, with rates saved per order item
- Referral links with 30-day, last-click attribution and checks against self-referral
- Permission checks on the server for every page, action and route
- Accessibility checked with axe at three screen widths; Lighthouse Accessibility 100

**Built with:** Next.js 16, React 19, TypeScript, PostgreSQL (Neon), Prisma, Better Auth, Tailwind CSS, Playwright, Vitest, Vercel

**Links:** [Live site](https://jcbstore.vercel.app) · [Code](https://github.com/Jether-20/jcbstore)

**Main image:** `screenshots/home.webp`. Others: `affiliate-dashboard.webp`, `merchant-dashboard.webp`, `product.webp`, `products-phone.webp`
