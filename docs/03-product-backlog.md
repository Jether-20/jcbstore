# Product Backlog: jcbstore

|                   |                                                    |
| ----------------- | -------------------------------------------------- |
| **Version**       | 1.17                                               |
| **Date**          | December 16, 2026                                  |
| **Product Owner** | Jether Bagor                                       |
| **Related**       | `01-project-charter.md` (v1.1), `02-srs.md` (v1.1) |

---

## How to read this backlog

- **ID:** `US-xx` = user story, `TS-xx` = technical story (setup or quality work)
- **Story:** _As a [role], I want [goal], so that [benefit]._
- **Refs:** SRS requirement IDs this story covers (traceability)
- **Pri:** M = Must, S = Should, C = Could
- **Pts:** effort estimate (1 = tiny, 2 = small, 3 = medium, 5 = large, 8 = very large)
- **AC:** acceptance criteria. A story is done only when every AC passes and the Definition of Done is met.

### Definition of Done

- All acceptance criteria pass (tested by Jether as QA)
- Lint, typecheck, and tests pass
- Tests written for business logic in the story
- Responsive (375 / 768 / 1280px) and has loading, empty, and error states (for UI stories)
- Merged to `master` and deployed on Vercel

### Workflow per story

1. Move the story to **In Progress** in HumanKa
2. Give Claude Code the story ID, story, refs, and AC
3. Review the diff, test against the AC, then commit: `feat(US-xx): short description`
4. Move to **Done**

---

## Sprint 0 — Setup and Documentation (Dec 8 – Dec 10)

| ID    | Story                                                                               | Refs         | Pri | Pts |
| ----- | ----------------------------------------------------------------------------------- | ------------ | --- | --- |
| TS-01 | Project setup: Next.js 16, TypeScript strict, Tailwind, shadcn/ui, ESLint, Prettier | NFR-MAINT-01 | M   | 2   |
| TS-02 | Neon + Prisma 7 connection, first migration, seed script skeleton                   | NFR-DATA-03  | M   | 2   |
| TS-03 | Better Auth setup with Prisma                                                       | NFR-SEC-01   | M   | 2   |
| TS-04 | Quality tooling: Vitest, Playwright, Husky + lint-staged, GitHub Actions CI         | NFR-MAINT-02 | M   | 3   |
| TS-05 | `CLAUDE.md`, `.env.example`, `ui-designer` subagent                                 | —            | M   | 1   |
| TS-06 | Docs: charter, SRS, backlog, system design, UI design, Scrum guide                  | —            | M   | 5   |

**TS-04 AC**

- `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e` all exist and pass on an empty project
- Pre-commit hook runs lint and format on staged files
- CI runs lint, typecheck, and unit tests on every push to `master` and on pull requests

---

## Sprint 1 — Accounts, Categories, Merchants (Dec 11 – Dec 17)

**Sprint goal:** Users can register and log in, apply as merchant, and approved merchants can manage their products.

| ID     | Story                                                             | Refs                   | Pri | Pts |
| ------ | ----------------------------------------------------------------- | ---------------------- | --- | --- |
| US-01  | Register with email and password                                  | FR-AUTH-01, 02, 05, 07 | M   | 3   |
| US-02  | Log in and log out                                                | FR-AUTH-04, NFR-SEC-09 | M   | 2   |
| US-03  | Edit my name in my profile                                        | FR-AUTH-03             | M   | 1   |
| US-03a | Personal information in my profile                                | FR-AUTH-08, NFR-SEC-08 | S   | 2   |
| US-03b | Profile picture                                                   | FR-AUTH-09             | S   | 3   |
| US-04  | Role and profile-based route protection                           | FR-AUTH-06, NFR-SEC-02 | M   | 3   |
| US-05  | Admin manages categories                                          | FR-ADM-03              | M   | 2   |
| US-06  | Customer applies as merchant                                      | FR-MER-01, 02          | M   | 2   |
| US-07  | Admin approves, rejects, or suspends merchants                    | FR-ADM-01              | M   | 3   |
| US-08  | Merchant creates, edits, and deactivates own products             | FR-MER-03, 04, 05      | M   | 5   |
| US-09  | Seed data: accounts, merchants, categories, 45 products, settings | NFR-DATA-04            | M   | 3   |

**US-01** — _As a guest, I want to register with only my email and password, so that signing up is fast._

- Form has only email, password, and confirm password
- Password under 8 characters shows an error; duplicate email shows an error
- `john.doe@gmail.com` → first name "John", last name "Doe"
- `johndoe@gmail.com` → first name "Johndoe", last name empty
- New account has role `CUSTOMER` and is logged in after registering
- Name-splitting logic has unit tests

**US-02** — _As a user, I want to log in and out, so that I can access my account._

- Wrong email or password shows one generic error (does not reveal which is wrong)
- After login, user returns to the page they came from (or home)
- Logout ends the session and redirects to home
- 3 wrong passwords for one email (or 10 failed logins from one IP) lock login for 15 minutes, even with the right password
- "Remember me" checkbox, unchecked by default: unchecked ends the session when the browser closes; checked keeps it for 14 days
- "Forgot password?" link opens a "Coming soon" page (no email provider in v1.0)
- Logout is in the header account menu

**US-03** — _As a user, I want to edit my first and last name, so that my profile is correct._

- Profile page shows current name and email (email read-only)
- Saving updates the name; empty first name shows an error

**US-03a** — _As a user, I want to add my personal information, so that my profile is complete._

- Profile page also has middle name, date of birth, and marital status; all optional
- Age is shown next to the date of birth and updates as soon as the date changes; it is never stored
- Date of birth must make the user 18 to 120 years old; future or impossible dates show an error
- Marital status: Single, Married, Widowed, Legally separated, Annulled, Prefer not to say
- The display name stays "First Last"; personal information is visible only to the user and admins

**US-03b** — _As a user, I want a profile picture, so that my account feels like mine._

- Upload a JPEG, PNG, or WebP image of at most 2 MB and at least 256 × 256 pixels; anything else shows an error (the type is checked by the file's bytes)
- The image is cropped to a square and resized to 512 × 512 WebP before it is stored (Vercel Blob)
- Replacing or removing the picture deletes the old file; removing asks for confirmation
- The picture shows in the profile page and the header account menu; without one, the user's initials show
- A user can only set a picture they uploaded; Better Auth's `/api/auth/update-user` route is closed

**US-04** — _As the platform, I want protected pages, so that users only see what they are allowed to._

- `/account/*` needs login; `/merchant/*` needs an approved merchant profile; `/affiliate/*` needs an approved affiliate profile; `/admin/*` needs `ADMIN`
- Unauthorized users are redirected (login page or home)
- Server actions and API routes check permission too, not only pages

**US-05** — _As an admin, I want to manage categories, so that products are organized._

- Admin can create, rename, and list categories
- Category names are unique; a slug is generated
- Names are unique ignoring case; renaming a category changes its slug; categories cannot be deleted in v1

**US-06** — _As a customer, I want to apply as a merchant, so that I can sell on jcbstore._

- Form: store name, store description, contact number, GCash payout number
- After submitting, status shows "Pending review"
- A user cannot submit a second application while one is pending or approved
- Store names are unique ignoring case; contact and GCash numbers are Philippine mobile numbers
- A rejected applicant sees the reason and can apply again; a suspended merchant and admins cannot apply
- A pending application cannot be edited in v1

**US-07** — _As an admin, I want to review merchant applications, so that only trusted sellers join._

- Admin sees a list with filters: pending, approved, rejected, suspended
- Admin can approve, reject (with reason), or suspend
- Approved merchant can access `/merchant`; a suspended merchant cannot
- Suspending needs a reason; a suspended merchant can be reactivated
- Only `PENDING` applications can be approved or rejected; if another admin already decided, the admin is told and nothing changes
- The decision is recorded with the admin and the date; an admin cannot review their own store
- Merchant access follows the profile status; the user's role does not change

**US-08** — _As a merchant, I want to manage my products, so that customers can buy them._

- Products of a merchant who is not approved (pending, rejected, suspended) are hidden from the store (moved from US-07: products get a merchant in this story)

- Merchant can create a product: name, description, price, stock, category, image URLs, commission rate
- Commission rate must be within the admin's min/max (default 5–30%)
- Merchant can edit and deactivate only their own products (checked on the server)
- Price is entered in pesos and stored in centavos

**US-09** — _As a developer, I want seed data, so that the store looks real and demos are easy._

- Follows `docs/seed-data.md` sections 1–5 exactly
- Creates settings, 7 categories, 6 merchant owner accounts with their merchant profiles (5 approved, 1 pending), and 45 products with images
- No admin, customer or affiliate accounts: the admin is a real account promoted with `npm run admin:promote`; TS-13 creates the accounts its demo activity needs
- Users are created through the Better Auth API; all use `SEED_DEMO_PASSWORD`
- Every merchant owner account can log in after seeding
- Never changes other accounts; an existing `.test` account the seed password does not log in is skipped
- Running the seed twice does not create duplicates

---

## Sprint 2 — Catalog, Cart, GCash Checkout (Dec 16 – Dec 24)

**Sprint goal:** A customer can find products, add from several merchants to one cart, and pay with GCash (test mode).

| ID     | Story                                                         | Refs                                                 | Pri | Pts |
| ------ | ------------------------------------------------------------- | ---------------------------------------------------- | --- | --- |
| TS-14  | Replace the legacy order schema with the design tables        | FR-ORD-10, NFR-DATA-01                               | M   | 3   |
| US-10  | Browse product list with category filter and pagination       | FR-CAT-01, 03, 05, 08                                | M   | 3   |
| US-11  | Search products by name                                       | FR-CAT-04                                            | M   | 2   |
| US-12  | View product detail page                                      | FR-CAT-02, 07                                        | M   | 2   |
| US-13  | Cart with items from many merchants                           | FR-CART-01–04                                        | M   | 5   |
| US-14  | Checkout creates order and merchant orders                    | FR-ORD-01–03, 08                                     | M   | 5   |
| US-15  | Pay with GCash (simulated)                                    | FR-ORD-04                                            | M   | 5   |
| US-16  | Payment webhook confirms payment                              | FR-ORD-05–07, BR-06, NFR-SEC-04, 05, NFR-DATA-01, 02 | M   | 8   |
| US-17  | Order history and order detail                                | FR-ORD-09, 10                                        | M   | 3   |
| US-18  | Sort products by newest and price                             | FR-CAT-06                                            | S   | 1   |
| US-19  | Guest cart moves to account on login                          | FR-CART-05                                           | S   | 2   |
| US-11b | Smart search: typos, more fields, relevance, live suggestions | FR-CAT-04                                            | S   | 5   |

**TS-14** — _As a developer, I want the database to match the system design, so that cart, checkout, and payment stories build on the right tables._

- Adds `CartItem`, `Order`, `MerchantOrder`, `OrderItem`, and `WebhookEvent` exactly as in `docs/04-system-design.md` section 3.3
- Removes the legacy `Order`, `OrderItem`, and `Commission` models and the legacy checkout that marked orders paid without payment
- `Order.affiliateId` points to `AffiliateProfile`; the legacy `Affiliate` and `ReferralClick` models stay until Sprint 3
- `MerchantEarning` and the new `Commission` table come with US-24 (Sprint 3)
- The legacy tables held only demo checkouts (no real payment), so the migration drops them; pages that used the legacy models are removed or updated so the app builds

**US-10** — _As a shopper, I want to browse products by category, so that I can find what I want._

- `/products` shows only active products of approved merchants, newest first, 12 per page
- Each card shows image, name, store name, and price; out-of-stock products show a badge and cannot be added
- Categories with visible products are listed with "All": a sidebar on desktop, horizontal pills on mobile; the active one is highlighted
- The title shows the category name (or "All products") and the number of products
- Page numbers with previous and next links appear only when there is more than one page; the category is kept when changing pages
- An invalid page number redirects to page 1; a page past the end redirects to the last page; an unknown category shows all products
- An empty category shows an empty state with a link to all products; the list has a loading skeleton
- Pagination logic has unit tests

**US-11** — _As a shopper, I want to search products by name, so that I can find a product quickly._

- A search box in the header: in the center on desktop, behind a search icon on mobile; it is shown on every store page
- Searching opens `/products?q=…` across all categories; the results page keeps the search when choosing a category, sort, or page
- Matches any part of the product name, ignoring case (e.g. "mug" finds "Ceramic Mug Set"); only visible products are found
- Spaces are trimmed; a blank search shows all products; at most 100 characters are used
- The title shows `Results for "…"` with the number of products; no match shows an empty state with "Clear search"
- Search parsing has unit tests

**US-11b** — _As a shopper, I want search to understand what I mean, so that I find products even with typos or other words._

- Finds products with small typos (e.g. "cerramic mug" finds "Ceramic Mug Set") using PostgreSQL trigram similarity (`pg_trgm`)
- Searches the product name, category, store name, and description; the name counts most
- Every word is matched on its own, in any order (e.g. "mug ceramic")
- Results are ordered by relevance when searching; choosing a sort in the dropdown still overrides it
- Only visible products are found; no external service or extra cost
- A trigram index keeps search fast as the catalog grows
- Ranking and matching rules have tests
- Live suggestions: from 2 characters, about 250 ms after the shopper stops typing, up to 6 matching products show under the search box (image, name, store, price), using the same smart search
- Clicking a suggestion opens the product; Enter or "See all results" opens the full results page (`/products?q=…`)
- Works with the keyboard (↑/↓ to choose, Enter to open, Esc to close) and screen readers (combobox), on desktop and in the mobile search
- No match shows "No products match …"; only the latest search is shown while typing fast

**US-18** — _As a shopper, I want to sort products, so that I can find the newest or cheapest ones._

- A "Sort" dropdown next to the title: Newest (default), Price: low to high, Price: high to low
- The sort is kept when changing category or page; changing the sort goes back to page 1
- A missing or unknown `?sort=` means Newest; products with the same price are shown newest first
- The dropdown is hidden when there are fewer than 2 products
- Sort logic has unit tests

**US-12** — _As a shopper, I want a product page, so that I can see the details before buying._

- `/products/[slug]` shows a breadcrumb (Home / category / product), the images with thumbnails, name, store name, price, stock, and description
- Stock shows "In stock (n)"; an out-of-stock product shows an "Out of stock" badge, a faded image, and no way to add it (FR-CAT-07)
- Qty [ - 1 + ] goes from 1 up to the stock, at most 10; the server checks again and the cart never holds more than the stock or 10 of one product
- Adding shows a toast; hidden (inactive or non-approved merchant) or unknown products show 404
- The affiliate box comes with US-22 (approved affiliates only); the store link comes with US-37
- Quantity rules and the add-to-cart action have tests

**US-13** — _As a shopper, I want one cart for products from different merchants, so that I can buy everything at once._

- Items are grouped by merchant with a subtotal per merchant and a grand total
- Quantity cannot go above stock; out-of-stock items cannot be added
- Totals are recalculated on the server
- Guest carts are kept in a cookie (product IDs and quantities only), so the server can compute guest totals

**US-19** — _As a shopper, I want my guest cart moved to my account when I log in, so that I do not lose what I picked._

- On login and on registration, the guest cart cookie moves into the account cart, then the cookie is cleared
- A product in both carts gets both quantities added, never above its stock or 10
- Hidden and out-of-stock guest products are skipped; new products are added only up to 30 per cart
- If moving the cart fails, the login still works and the cookie is kept for the next login

**US-14** — _As a customer, I want to check out, so that I can place my order._

- Requires login; collects shipping name, address, phone (validated)
- Creates one `PENDING` order and one merchant order per merchant
- A merchant cannot check out their own products (BR-03)

**US-15** — _As a customer, I want to pay with GCash, so that I can use my usual payment method._

- "Pay with GCash" places the order and sends the customer to the simulated GCash page, clearly marked as a test payment (no real money)
- The page shows the order number and total; only the customer who placed the order can open it, and only while the order is `PENDING`
- The payment step is behind a payment provider interface, so PayMongo can be added later without changing checkout
- After paying (or failing), the customer returns to a payment result page
- The result page shows "Waiting for confirmation" until the webhook updates the order

**US-16** — _As the platform, I want payments confirmed only by signed payment events, so that nobody can fake a paid order._

- "Pay" on the simulated GCash page sends a signed "payment paid" event and "Cancel" a "payment failed" event, through the same handler as `POST /api/webhooks/payment`
- Webhook signature is verified; invalid calls are rejected and logged
- On success, in one transaction: order → `PAID`, stock reduced, prices and rates locked, merchant orders → `TO_SHIP`
- On failure or expiry: order → `CANCELLED`; there is no scheduled cleanup of unpaid `PENDING` orders in v1
- Merchant earnings and commissions are added to this transaction by US-24 (Sprint 3)
- The same webhook event received twice changes nothing the second time
- Every webhook event is saved with its ID and result
- Tests cover success, failure, duplicate event, and bad signature

**US-17** — _As a customer, I want to see my orders, so that I can track them._

- List of my orders with date, total, and status
- Order detail shows items grouped by merchant with each merchant order's status
- A customer cannot open another customer's order

---

## Sprint 3 — Affiliate Program (Dec 18 – Dec 24)

**Sprint goal:** Affiliates can share links, and referred paid orders create correct commissions.

| ID    | Story                                                  | Refs                                               | Pri | Pts |
| ----- | ------------------------------------------------------ | -------------------------------------------------- | --- | --- |
| TS-15 | Replace the legacy affiliate schema with design tables | NFR-DATA-01                                        | M   | 3   |
| US-20 | Customer applies as affiliate                          | FR-AFF-01, 02                                      | M   | 2   |
| US-21 | Admin approves, rejects, or suspends affiliates        | FR-ADM-02                                          | M   | 2   |
| US-22 | Affiliate gets a referral code and copyable links      | FR-AFF-03                                          | M   | 2   |
| US-23 | Track referral clicks with a 30-day cookie             | FR-AFF-04, BR-04, NFR-SEC-07                       | M   | 3   |
| US-24 | Money split and commission on paid orders              | FR-AFF-06, FR-PAY-01–05, BR-01, 02, 05, 08, 09, 10 | M   | 8   |
| US-25 | Affiliate dashboard                                    | FR-AFF-07, 08                                      | M   | 5   |
| US-26 | Count one click per visitor per day                    | FR-AFF-05                                          | S   | 1   |

**TS-15** — _As a developer, I want the affiliate tables to match the system design, so that the affiliate stories build on the right tables._

- `ReferralClick` points to `AffiliateProfile` and stores `visitorHash`, as in `docs/04-system-design.md` section 3.3, with its two indexes
- Adds `MerchantEarning` and `Commission` (one per merchant order, `PENDING` / `APPROVED` / `REVERSED` / `PAID`) exactly as in section 3.3
- Removes the legacy `Affiliate` model, the `/r/CODE` link route and the legacy affiliate helpers; the migration drops the legacy tables (demo data only)
- Pages that used the legacy models are updated so the app builds

**US-20** — _As a customer, I want to apply as an affiliate, so that I can earn by sharing products._

- `/account/become-affiliate` keeps the program info and adds the application form: how I will promote (20–500 characters) and a GCash payout number (Philippine mobile number), and I accept the program rules (single tier, no self-referral)
- Customers and merchants may apply; admins never
- A new application is `PENDING`; the page then shows its status instead of the form
- After a rejection the page shows the reason and I may apply again (same profile, back to `PENDING`); pending, approved or suspended affiliates cannot apply
- An approved affiliate sees a link to the affiliate dashboard; a suspended one sees the reason

**US-21** — _As an admin, I want to review affiliates, so that only trusted people earn commissions._

- `/admin/affiliates` lists affiliates in tabs by status (pending first) with name, email, applied date
- The detail page shows the promotion note and GCash number (visible only to admins and the owner)
- Approve `PENDING → APPROVED`, reject `PENDING → REJECTED` (reason), suspend `APPROVED → SUSPENDED` (reason), reactivate `SUSPENDED → APPROVED`
- Approval creates the referral code: the first name in capitals (letters A–Z only, at most 8; `AFF` if none) and the lowest free two-digit number, e.g. `MARIA01`, `MARIA02`; the code never changes, also after reactivation
- Two admins deciding at once never overwrite each other (same guard as merchant review)

**US-22** — _As an affiliate, I want my referral code and links, so that I can share them._

- `/affiliate/links` shows my code and my store link (`/?ref=CODE`) with a copy button
- On a product page an approved affiliate sees a box with that product's link (`/products/[slug]?ref=CODE`), a copy button and what they earn per sale (rate and amount)
- The box is not shown on the affiliate's own products (a merchant earns no commission on their own products)
- The affiliate pages share the dashboard layout from `docs/05-ui-design.md` (sidebar: Dashboard, Links)

**US-23** — _As an affiliate, I want my link visits tracked, so that I get credit for sales I bring._

- Any page with `?ref=CODE` of an approved affiliate records a click and sets a 30-day cookie
- A newer valid code replaces the older one (last click wins)
- Codes of non-approved affiliates are ignored
- Clicks are rate-limited; IPs are stored only as a hash
- `?ref=` is removed from the address bar after it is sent, so a copied or reloaded link does not count again
- Rate limit: at most 20 recorded clicks per visitor per day across all affiliates; the visitor hash is the IP and user agent hashed with `REFERRAL_HASH_SALT`

**US-24** — _As the platform, I want each paid order split correctly, so that merchants, affiliates, and the platform get the right amounts._

- For each item: platform fee = total × fee rate; commission = total × commission rate (0 if no valid referral); merchant earning = total − fee − commission
- No commission when the buyer is the referring affiliate
- All amounts in centavos, rounded down; remainder goes to the merchant
- Earnings and commissions are created as `PENDING` inside the webhook transaction
- Unit tests cover: no referral, with referral, self-referral, rounding, multiple merchants in one order
- Checkout sets the order's affiliate from the referral cookie; at payment the affiliate is checked again (still approved and not the buyer)
- No commission on items of a merchant owned by the referring affiliate
- A repeated payment event creates no second earning or commission

**US-25** — _As an affiliate, I want a dashboard, so that I can see how I am doing._

- Shows clicks, referred orders, conversion rate, and earnings by status
- List of commissions: date, product, amount, status
- Shows only the logged-in affiliate's data
- Referred orders count only paid orders; conversion rate = referred orders ÷ clicks (0% with no clicks)
- A commission covers one merchant order: the list shows its first product and "+ N more"; 10 per page
- Empty state: "No commissions yet. Share your link to start earning." with a copy-link button

**US-26** — _As an affiliate, I want honest click counts, so that my conversion rate is real._

- Clicks from the same visitor for the same affiliate count once per day (Philippine time)
- Extra clicks still update the referral cookie (last click wins) but are not recorded
- Unit tests cover the day boundary

---

## Sprint 4 — Fulfillment, Earnings, Payouts, Admin (Dec 19 – Dec 25)

**Sprint goal:** Merchants fulfill orders, earnings get approved, and payouts and refunds work.

| ID    | Story                                                 | Refs                        | Pri | Pts |
| ----- | ----------------------------------------------------- | --------------------------- | --- | --- |
| TS-16 | Payout table and links from earnings and commissions  | docs/04 3.3                 | M   | 2   |
| US-27 | Merchant views and updates own merchant orders        | FR-MER-06                   | M   | 3   |
| US-28 | Merchant dashboard with sales and earnings            | FR-MER-07                   | M   | 3   |
| US-29 | Earnings and commissions approved after return window | FR-PAY-06, FR-ADM-07        | M   | 3   |
| US-30 | Merchant and affiliate request payouts                | FR-MER-08, FR-AFF-09        | M   | 3   |
| US-31 | Admin marks payouts as paid                           | FR-ADM-08, FR-PAY-08        | M   | 3   |
| US-32 | Admin refunds a full order                            | FR-ADM-06, FR-PAY-07, BR-11 | M   | 3   |
| US-33 | Admin settings: platform fee and commission rates     | FR-ADM-05, BR-12            | M   | 2   |
| US-34 | Admin views and deactivates any product               | FR-ADM-04                   | M   | 2   |
| US-35 | Minimum payout ₱500                                   | FR-PAY-09                   | S   | 1   |
| US-36 | Admin dashboard totals                                | FR-ADM-10                   | S   | 3   |
| US-37 | Public merchant store page                            | FR-MER-09                   | S   | 2   |
| US-38 | Merchant edits store profile                          | FR-MER-10                   | S   | 1   |
| US-39 | Admin marks a merchant order delivered                | FR-ADM-06, FR-ADM-09        | S   | 2   |
| US-44 | 24-hour return window; no refund after it             | FR-ADM-06, BR-11, BR-12     | M   | 2   |

**TS-16** — _As a developer, I want the payout table in place, so that the payout stories build on the right tables._

- Adds `Payout` exactly as in `docs/04-system-design.md` section 3.3 (`payeeType`, exactly one of `merchantId` / `affiliateId`, amount ≥ 0, GCash snapshot, `REQUESTED` / `PAID`, reference, dates)
- `MerchantEarning` and `Commission` get `payoutId` (→ `Payout`, optional)
- At most one `REQUESTED` payout per merchant and per affiliate (partial unique indexes in the migration SQL)

**US-27** — _As a merchant, I want to manage my orders, so that customers get their products._

- `/merchant/orders`: my merchant orders, newest first, 10 per page, with tabs by status (To ship first); unpaid and cancelled orders are not listed
- `/merchant/orders/[id]`: customer shipping details (name, address, phone) and items; only my own merchant orders (another store's is "not found")
- Status moves only forward: `TO_SHIP` → `SHIPPED` → `DELIVERED`, one step per click, with a confirm for Delivered
- The shipped and delivered dates are saved (delivered starts the return window, 24 hours since US-44)
- Delivered can be set only 24 hours or more after shipped (the button shows when it opens)
- A refunded order hides the customer's address and phone
- Two tabs changing the same order at once: only the first change counts
- The merchant sidebar gets Orders (docs/05 8.6)

**US-28** — _As a merchant, I want a dashboard, so that I can see how my store is doing._

- `/merchant` shows sales (paid, not refunded, merchant order subtotals), orders to ship, and earnings by status (pending, approved, paid, reversed)
- "Orders to ship": the five oldest with a "See all" link to `/merchant/orders`
- Shows only my store's data

**US-29** — _As an admin, I want earnings approved after the return window, so that refunds are handled before money is paid out._

- `/admin/earnings` lists pending earnings and commissions of merchant orders delivered `returnWindowDays` (7, 1 since US-44) or more days ago, oldest first
- Admin approves one, or all listed, at once; each becomes `APPROVED` with the approval date
- Items still in the window, of refunded orders, or no longer `PENDING` cannot be approved (checked again on the server)
- Each row shows the shipped and delivered dates; a merchant order delivered within 48 hours of being shipped is flagged for a closer look
- The admin sidebar gets Earnings

**US-30** — _As a merchant or affiliate, I want to request a payout, so that I receive my money._

- `/merchant/payouts` and `/affiliate/payouts` show the approved, unpaid balance, the GCash payout number and past requests
- A request takes every approved, unpaid item; the amount and GCash number are saved on the request
- Only one open (`REQUESTED`) request at a time; a second request is refused
- Items in a request cannot be requested again
- The affiliate sidebar gets Commissions (the commission list) and Payouts; the merchant sidebar gets Payouts

**US-31** — _As an admin, I want to mark payouts as paid, so that merchants and affiliates know they got their money._

- `/admin/payouts` lists requests (open first) with payee, type, amount, GCash number and date
- Mark as paid asks for the GCash reference number and a confirm; the payout and every item in it become `PAID` with the date
- A payout can be marked paid only once
- The admin sidebar gets Payouts

**US-32** — _As an admin, I want to refund an order, so that problem orders are handled fairly._

- Builds on the order pages from US-39
- Only `PAID` orders can be refunded; refund covers the full order, with a confirm
- Order and merchant orders → `REFUNDED` with the date; unpaid earnings and commissions → `REVERSED`
- Already `PAID` items are not changed (shown as a warning before and after)
- Stock is not put back

**US-33** — _As an admin, I want to set the rates, so that the platform earns what it should._

- `/admin/settings` edits platform fee, default commission, minimum and maximum commission (percent, up to two decimals)
- Rules: 0–50% fee; 0% ≤ minimum ≤ default ≤ maximum ≤ 50%; fee + maximum ≤ 100%
- New rates apply to orders paid after the change; past order items keep their locked rates
- Products whose commission rate is outside a new range keep it until edited; the product form then asks for a rate in range
- The admin sidebar gets Settings

**US-34** — _As an admin, I want to see and deactivate any product, so that bad listings can be removed._

- `/admin/products` lists all products (name, store, category, price, stock, active), search by name, 20 per page
- Admin deactivates or reactivates any product with a confirm
- The admin sidebar gets Products

**US-35** — _As the platform, I want a minimum payout, so that payouts are worth the transfer._

- A payout request below `minPayoutCentavos` (₱500) is refused; the button is disabled and says how much more is needed

**US-36** — _As an admin, I want totals, so that I can see how the platform is doing._

- `/admin` shows total sales (paid, not refunded), platform fees, paid orders, approved merchants, approved affiliates, and amounts owed (approved, unpaid earnings and commissions) and open payout requests

**US-37** — _As a shopper, I want a store page, so that I can see everything one merchant sells._

- `/store/[slug]` shows the store name, description and its active products, 12 per page, newest first
- A pending, rejected or suspended store is "not found"
- The product page's store name links here

**US-38** — _As a merchant, I want to edit my store profile, so that my details stay current._

- `/merchant/store` edits the description, contact number and GCash number (same rules as the application)
- The store name and slug cannot be changed
- A change to the GCash number does not change an open payout request (it keeps its snapshot)
- The merchant sidebar gets Store

**US-39** — _As an admin, I want to mark a merchant order delivered, so that earnings do not get stuck when a merchant forgets._

- `/admin/orders` lists all orders, newest first, 10 per page; `/admin/orders/[orderNumber]` shows the customer, referral, merchant orders with their dates, items and money split
- On that page the admin marks a `SHIPPED` merchant order of a `PAID` order `DELIVERED` with a confirm; the delivered date is saved
- The merchant's 24-hour wait after shipping does not apply to the admin
- The admin sidebar gets Orders

**US-44** (Product Owner decision, Dec 22) — _As the platform, I want refunds only within a 24-hour return window, so that the merchant, not the platform, carries a refund._

- The return window is 24 hours after delivery (`returnWindowDays` = 1, production too); earnings and commissions are approvable after it
- A refund is refused once any merchant order of the order was delivered 24 hours ago or more, with no exception; the admin order page shows when the window ended instead of the refund button
- Before delivery, or within 24 hours of it, the refund works as in US-32; the refund dialog says when the window ends
- Texts that said "7-day" now say "24 hours"

---

## Sprint 5 — Testing, Security, Polish (Dec 22 – Dec 28)

**Sprint goal:** The app is tested, secure, fast, and ready to show.

| ID    | Story                                                                                  | Refs                         | Pri | Pts |
| ----- | -------------------------------------------------------------------------------------- | ---------------------------- | --- | --- |
| TS-07 | E2E test: register → buy from two merchants → GCash test payment                       | NFR-MAINT-04                 | M   | 3   |
| TS-08 | E2E test: referral link → order → commission                                           | NFR-MAINT-04                 | M   | 3   |
| TS-09 | Security review: auth checks, ownership checks, webhook, input validation              | NFR-SEC-01–08                | M   | 3   |
| TS-10 | Performance and accessibility: Lighthouse 90+ on store pages                           | NFR-PERF-01–03, NFR-UX-01–05 | M   | 3   |
| TS-11 | README, screenshots, demo accounts, portfolio entry                                    | NFR-MAINT-05                 | M   | 2   |
| TS-12 | Bug-fix buffer from Sprint 1–4 reviews                                                 | —                            | M   | 5   |
| TS-13 | Demo activity seed: orders, clicks, earnings, commissions, payouts (via real services) | NFR-DATA-04                  | M   | 3   |
| US-41 | Flag paid orders with no stock for refund                                              | FR-ORD-11                    | S   | 2   |
| US-42 | Admin cancels a stuck payout request                                                   | FR-ADM-08                    | S   | 2   |
| US-43 | Refund records the admin and the GCash refund reference                                | FR-ADM-06                    | S   | 2   |

**US-42** (from the US-31 security review): a payout that cannot be paid (payee suspended, items changed) stays `REQUESTED`, which blocks a new request and, under the US-32 rule, refunds of its orders. The admin cancels it after a confirm: in one transaction lock the payout, release its `APPROVED` items (`payoutId = null`) and cancel the request, with an audit log line. The admin gives a reason (5–200 characters), which the payee sees on their Payouts page; the payee can then ask again.

**US-43** (from the US-32 security review): today who refunded an order is only in the Vercel log, which is kept for a short time, and the money returned to the buyer in GCash has no record. A refund then saves who did it and the GCash refund reference on the order:

- The refund dialog asks for the GCash reference of the money returned to the buyer (same rules as the payout reference: spaces dropped, uppercased, 6–30 letters, digits or `-`)
- `Order` gets `refundedById` (the admin) and `refundReference`, saved in the refund transaction; the reference is unique, so one transfer cannot settle two refunds
- The admin order page shows who refunded the order, when, and the reference
- Orders refunded before US-43 keep both fields empty

---

## Summary

| Sprint   | Must pts | Should/Could pts |
| -------- | -------- | ---------------- |
| Sprint 0 | 15       | 0                |
| Sprint 1 | 24       | 5                |
| Sprint 2 | 36       | 8                |
| Sprint 3 | 25       | 1                |
| Sprint 4 | 24       | 9                |
| Sprint 5 | 22       | 6                |

If a sprint runs late, drop its **Should** and **Could** stories first and move them to the next sprint or to Future.

---

## Future (not in v1.0)

- Credit/debit cards, Maya, and other payment methods
- Real payouts via GCash disbursement API
- Email notifications and password reset
- Product reviews, ratings, wishlists, merchant ratings
- Shipping rates, couriers, live tracking
- Partial and per-merchant refunds
- Discount codes and promotions
- Buyer–merchant chat
- Merchant analytics charts
- US-40 Affiliate filters stats by date range (FR-AFF-10, 2 pts; moved from Sprint 5)
- Keep a history of login devices (keyed hash of IP and browser, about 90 days) so the self-referral flag still works after a logout (TS-12b security review M1; needs a migration)
- US-45 Buyer confirms receipt to start the return window (BR-11, 3 pts; moved from Sprint 5)
- From the TS-09 security review (Low): update `prisma` and `@vercel/blob` when compatible versions fix the `npm audit` findings; a clear limit and message for orders and payouts above about ₱21.4 million; a limit on image uploads per user; a limit on unpaid orders per customer

**US-45** (from the US-44 security review, Product Owner decision Dec 22): today only the merchant (or an admin) marks an order delivered, which starts the 24-hour return window, so a merchant can close the window on goods never sent, and on an order with several merchants the first delivery closes it for the whole order. The buyer confirms receipt on their order page, and that starts the window; how a merchant's "delivered" is handled when the buyer never confirms is decided at planning.

---

## Change Log

| Version | Date         | Change                                                                                                                                                                                                   | Reason                                                                               |
| ------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| 1.0     | Dec 9, 2026  | Initial backlog                                                                                                                                                                                          | Based on SRS v1.1                                                                    |
| 1.1     | Dec 9, 2026  | US-09 updated to follow `seed-data.md` (5 approved + 1 pending merchant, 45 products); added TS-13 demo activity seed                                                                                    | Final seed plan                                                                      |
| 1.2     | Dec 11, 2026 | US-02: added login lock, remember me, forgot password placeholder, logout in account menu                                                                                                                | Product Owner decision during US-02 planning                                         |
| 1.3     | Dec 12, 2026 | Added US-03a personal information and US-03b profile picture                                                                                                                                             | Product Owner decision after US-03                                                   |
| 1.4     | Dec 13, 2026 | US-05: names unique ignoring case, slug follows renames, no delete in v1                                                                                                                                 | Product Owner decision during US-05 planning                                         |
| 1.5     | Dec 13, 2026 | US-06: unique store name ignoring case, PH mobile numbers, reapply after rejection, no admin applications, no edits while pending                                                                        | Product Owner decision during US-06 planning                                         |
| 1.6     | Dec 13, 2026 | US-07: suspend reason, reactivate, audit of decisions, no `MERCHANT` role; hiding suspended merchants' products moved to US-08                                                                           | Product Owner decision during US-07 planning                                         |
| 1.7     | Dec 13, 2026 | US-08: images are uploaded (Vercel Blob, checked and re-encoded) and stored as URLs; products are deactivated, never deleted; slug fixed at creation; old demo products removed until US-09              | Product Owner decisions during US-08 planning                                        |
| 1.8     | Dec 14, 2026 | US-09: only merchant owner accounts are seeded (no admin, customer or affiliate demo accounts); the seed only creates what is missing                                                                    | Product Owner decision during US-09 planning                                         |
| 1.9     | Dec 14, 2026 | US-03b: pictures at least 256 × 256; remove asks first; `/api/auth/update-user` closed                                                                                                                   | Product Owner decisions during US-03b planning                                       |
| 1.10    | Dec 16, 2026 | Sprint 2 starts Dec 16; added TS-14 (replace legacy order schema); guest cart in a cookie; US-16 earnings and commissions moved to US-24; no cleanup job for unpaid orders; summary counts US-03a/US-03b | Product Owner decisions during Sprint 2 planning                                     |
| 1.11    | Dec 15, 2026 | US-10 acceptance criteria: newest first, invalid pages redirect, unknown category shows all                                                                                                              | Product Owner decisions during US-10 planning                                        |
| 1.12    | Dec 15, 2026 | US-18 acceptance criteria: three sort options, sort kept across category and page                                                                                                                        | Product Owner decisions during US-18 planning                                        |
| 1.13    | Dec 16, 2026 | US-11 acceptance criteria: header search, all categories, name contains, ignoring case                                                                                                                   | Product Owner decisions during US-11 planning                                        |
| 1.14    | Dec 16, 2026 | Added US-11b smart search (Should, 3 pts) after US-11                                                                                                                                                    | Product Owner wants search to be intelligent; AI search left for later               |
| 1.15    | Dec 16, 2026 | US-12 acceptance criteria: gallery, stock, quantity up to stock (max 10), affiliate box moved to US-22                                                                                                   | Product Owner decisions during US-12 planning                                        |
| 1.16    | Dec 16, 2026 | US-15 and US-16: simulated GCash and signed payment events instead of PayMongo                                                                                                                           | Product Owner decision: an unactivated PayMongo account is deactivated after 30 days |
| 1.17    | Dec 17, 2026 | Sprint 3 starts Dec 18; added TS-15; acceptance criteria for US-20, 21, 22, 26 and more for US-23, 24, 25; `MARIA01` codes; `?ref=CODE` links only; merchants may be affiliates                          | Product Owner decisions during Sprint 3 planning                                     |
| 1.17    | Dec 17, 2026 | US-11b: live search suggestions under the search box; 3 to 5 points                                                                                                                                      | Product Owner wants products to show while typing                                    |
| 1.18    | Dec 18, 2026 | Sprint 4 starts Dec 19; added TS-16 (payout table); acceptance criteria for all Sprint 4 stories; refunds keep stock; store name fixed; manual approval; one open payout with all approved items         | Product Owner decisions during Sprint 4 planning                                     |
| 1.19    | Dec 21, 2026 | Added US-42 admin cancels a stuck payout request (Should, 2 pts) to Sprint 5                                                                                                                             | US-31 security review                                                                |
| 1.20    | Dec 21, 2026 | Added US-43 refund records the admin and the GCash refund reference (Should, 2 pts) to Sprint 5                                                                                                          | US-32 security review; Product Owner decision                                        |
| 1.21    | Dec 22, 2026 | Added US-44 24-hour return window, no refund after it (Must, 2 pts) to Sprint 4                                                                                                                          | Product Owner decision: the merchant carries a refund                                |
| 1.22    | Dec 22, 2026 | Added US-45 buyer confirms receipt to start the return window (Could, 3 pts) to Sprint 5                                                                                                                 | US-44 security review; Product Owner decision                                        |
| 1.23    | Dec 22, 2026 | Sprint 5 starts Dec 22 (Sprint 4 finished three days early); build order in `docs/sprints/sprint-05.md`                                                                                                  | Product Owner decision                                                               |
| 1.24    | Dec 25, 2026 | US-40 and US-45 (Could) moved from Sprint 5 to Future                                                                                                                                                    | Product Owner decision: time for the Must items                                      |
| 1.25    | Dec 30, 2026 | Low findings of the TS-09 security review added to Future                                                                                                                                                | Product Owner decision                                                               |
