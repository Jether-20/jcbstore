# System Design: jcbstore

|             |                                                    |
| ----------- | -------------------------------------------------- |
| **Version** | 1.23                                               |
| **Date**    | December 16, 2026                                  |
| **Author**  | Jether Bagor                                       |
| **Related** | `02-srs.md` (v1.1), `03-product-backlog.md` (v1.0) |

---

## 1. Architecture Overview

```mermaid
flowchart LR
    B[Browser] -->|pages, server actions| N[Next.js 16 app on Vercel]
    N -->|Prisma + Neon adapter| D[(Neon PostgreSQL)]
    N -->|create GCash checkout| P[Payment provider: simulated GCash]
    P -->|redirect back| B
    P -->|signed webhook event: payment result| N
```

| Layer              | Choice                     | Notes                                                                                                                             |
| ------------------ | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Rendering          | React Server Components    | Pages read data on the server; little client JS                                                                                   |
| Mutations          | Server Actions             | Forms (register, products, checkout, admin actions)                                                                               |
| External endpoints | Route Handlers             | `/api/webhooks/payment`, `/api/referrals/click`, `/api/search/suggest` (no auth API, see section 5)                               |
| Route guard        | `proxy.ts`                 | Fast redirect for logged-out users. **Real permission checks are always repeated on the server** in each page, action, and route. |
| Database           | Neon PostgreSQL + Prisma 7 | Pooled URL for the app, unpooled URL for migrations                                                                               |
| Region             | Singapore                  | Neon in `ap-southeast-1`; Vercel Functions in `sin1` (`vercel.json`) so each query stays in the same region                       |
| Auth               | Better Auth                | Email + password, database sessions                                                                                               |
| Payments           | Simulated GCash            | GCash only, no real money; behind a `PaymentProvider` interface (PayMongo can be added); paid only by a verified webhook event    |

---

## 2. Folder Structure

```
src/
  app/
    (store)/              # public: home, products, product/[slug], store/[slug], cart
    (auth)/               # login, register
    account/              # profile, orders, become-merchant, become-affiliate
    checkout/             # checkout, payment result
    merchant/             # dashboard, products, orders, payouts, profile
    affiliate/            # dashboard, links, commissions, payouts
    admin/                # dashboard, merchants, affiliates, categories, products,
                          # orders, earnings, payouts, settings
    api/
      webhooks/payment/   # payment webhook
      referrals/click/    # records referral clicks, sets cookie
  components/
    ui/                   # shadcn/ui
    store/ merchant/ affiliate/ admin/ shared/
  server/
    domain/               # PURE business logic, no database (fully unit-tested)
      money.ts            #   peso/centavo conversion, rate math, rounding
      split.ts            #   platform fee, commission, merchant earning
      names.ts            #   first/last name from email
      login-throttle.ts   #   login lock rules (attempts, window, lock time)
      referral.ts         #   attribution rules (self-referral, last click)
    services/             # business operations that use the database
      orders.ts  payments.ts  referrals.ts  earnings.ts  payouts.ts  login-throttle.ts
    auth/                 # getSession, requireRole, requireMerchant, requireAffiliate
  lib/
    db.ts                 # Prisma client (Neon adapter)
    auth.ts               # Better Auth config
    payments/             # PaymentProvider interface, simulated GCash provider, event signing
    validation/           # Zod schemas
  proxy.ts
prisma/
  schema.prisma
  migrations/
  seed.ts
tests/
  unit/                   # Vitest
  e2e/                    # Playwright
```

**Rule:** Money and business rules live in `server/domain/` as pure functions. Pages and actions never calculate money themselves.

---

## 3. Data Model

### 3.1 Conventions

- **Money:** integer centavos, field names end in `Centavos` (₱1,299.00 = `129900`)
- **Rates:** integer **basis points**, field names end in `Bps` (10% = `1000`, 5% = `500`). No floats anywhere in money math.
- **IDs:** **UUID v7** stored as native PostgreSQL `uuid` (Prisma: `@id @default(uuid(7)) @db.Uuid`). Time-ordered for better index performance. Better Auth is configured to generate UUIDs too, so every table uses the same ID type. Exception: `WebhookEvent.id` uses PayMongo's event ID.
- **Timestamps:** `createdAt`, `updatedAt` on every main table
- **Better Auth tables** (`user`, `session`, `account`, `verification`) are generated by the Better Auth CLI. The `user` table is extended with `firstName`, `lastName`, and `role`.

### 3.2 ERD

```mermaid
erDiagram
    User ||--o| MerchantProfile : "may have"
    User ||--o| AffiliateProfile : "may have"
    User ||--o{ CartItem : has
    User ||--o{ Order : places
    MerchantProfile ||--o{ Product : sells
    Category ||--o{ Product : groups
    Product ||--o{ CartItem : "in"
    Order ||--|{ MerchantOrder : "split into"
    MerchantProfile ||--o{ MerchantOrder : fulfills
    MerchantOrder ||--|{ OrderItem : contains
    Product ||--o{ OrderItem : "sold as"
    AffiliateProfile ||--o{ Order : "referred"
    AffiliateProfile ||--o{ ReferralClick : gets
    MerchantOrder ||--|| MerchantEarning : creates
    MerchantOrder ||--o| Commission : "may create"
    AffiliateProfile ||--o{ Commission : earns
    MerchantProfile ||--o{ MerchantEarning : earns
    Payout ||--o{ MerchantEarning : pays
    Payout ||--o{ Commission : pays
```

### 3.3 Tables

**User** (Better Auth + extra fields)

| Field                                 | Type                                                                                       | Notes                                                                      |
| ------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| id, email, emailVerified, name, image | Better Auth                                                                                | `name` = "First Last"; `image` = profile picture URL or null (US-03b)      |
| firstName                             | String                                                                                     | Suggested from email                                                       |
| lastName                              | String?                                                                                    | Empty if no separator                                                      |
| role                                  | Enum `CUSTOMER`, `ADMIN`                                                                   | Default `CUSTOMER`                                                         |
| middleName                            | String?                                                                                    | US-03a; not part of `name`                                                 |
| birthDate                             | Date?                                                                                      | US-03a; age 18–120; age is computed (`server/domain/age.ts`), never stored |
| maritalStatus                         | Enum? `SINGLE`, `MARRIED`, `WIDOWED`, `LEGALLY_SEPARATED`, `ANNULLED`, `PREFER_NOT_TO_SAY` | US-03a                                                                     |

**MerchantProfile**

| Field           | Type                                                | Notes                                          |
| --------------- | --------------------------------------------------- | ---------------------------------------------- |
| id              | String                                              |                                                |
| userId          | String, unique                                      | One per user                                   |
| storeName       | String                                              |                                                |
| slug            | String, unique                                      | For `/store/[slug]`                            |
| description     | String                                              |                                                |
| contactNumber   | String                                              |                                                |
| gcashNumber     | String                                              | Payout number; visible to owner and admin only |
| gcashChangedAt  | DateTime?                                           | Last GCash change at /merchant/store (US-38)   |
| status          | Enum `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED` |                                                |
| rejectionReason | String?                                             | Status reason: why rejected or suspended       |
| approvedAt      | DateTime?                                           |                                                |
| reviewedById    | → User?                                             | Admin who made the last decision (SetNull)     |
| reviewedAt      | DateTime?                                           | When the last decision was made                |

- Store names are unique ignoring case (index on `lower(store_name)`); the slug comes from `server/domain/slug.ts`.
- Applying (US-06) happens at `/account/become-merchant`, because `/merchant/*` is only for approved merchants. The same page shows the status afterwards.
- Who may apply (`server/domain/merchant.ts`): no profile → apply; `REJECTED` → apply again any number of times, reusing the same row (status back to `PENDING`, reason cleared); `PENDING`, `APPROVED`, `SUSPENDED` → no; `ADMIN` → never.
- Contact and GCash numbers are Philippine mobile numbers stored as `09XXXXXXXXX` (`server/domain/phone.ts`).

- Admin review (US-07) at `/admin/merchants` (tabs by status) and `/admin/merchants/[id]`: approve `PENDING → APPROVED`, reject `PENDING → REJECTED` (reason), suspend `APPROVED → SUSPENDED` (reason), reactivate `SUSPENDED → APPROVED` (`REVIEW_TRANSITIONS` in `server/domain/merchant.ts`). One guarded `updateMany` on `id`, the starting status and the `updatedAt` the admin saw, so concurrent decisions never overwrite each other. The user's role never changes: access to `/merchant/*` follows the status.

**AffiliateProfile**

| Field           | Type                    | Notes                                 |
| --------------- | ----------------------- | ------------------------------------- |
| id              | String                  |                                       |
| userId          | String, unique          |                                       |
| code            | String, unique          | e.g. `MARIA01`, generated on approval |
| promotionNote   | String                  | How they will promote                 |
| gcashNumber     | String                  |                                       |
| status          | Enum (same as merchant) |                                       |
| rejectionReason | String?                 |                                       |
| approvedAt      | DateTime?               |                                       |

- Applying (US-20) happens at `/account/become-affiliate`. Customers and merchants may apply; admins never. Same reapply rule as merchants: `REJECTED` → apply again (same row, back to `PENDING`); `PENDING`, `APPROVED`, `SUSPENDED` → no.
- Admin review (US-21) at `/admin/affiliates` and `/admin/affiliates/[id]` with the same transitions, guarded update and audit fields (`reviewedById`, `reviewedAt`) as merchant review; the review dialogs are shared (`components/admin/ReviewActions.tsx`).
- Code (US-21): created on approval and never changed: first name in capitals (A–Z only, at most 8 letters; `AFF` if none) + the lowest free two-digit number (`MARIA01`, `MARIA02`).
- Referral links are `?ref=CODE` on any page (no `/r/CODE` route).

**Category**: `id`, `name` (unique ignoring case: index on `lower(name)`), `slug` (unique), `createdAt`, `updatedAt`

- Managed by admins at `/admin/categories` (US-05): create, rename, list with product counts. No delete or deactivate in v1.
- Name: trimmed, spaces collapsed, NFC; 2–40 characters; starts with a letter; letters, digits, spaces and `& - ' ’ , .`.
- Slug is generated from the name by `server/domain/slug.ts` (accents removed, `&` → `and`, other characters → `-`, max 60) and changes when the category is renamed. A name with an empty slug is rejected.
- `Product.categoryId` uses `onDelete: Restrict`: a category that has products cannot be deleted.

**Product**

| Field                            | Type              | Notes                                               |
| -------------------------------- | ----------------- | --------------------------------------------------- |
| id                               | String            |                                                     |
| merchantId                       | → MerchantProfile |                                                     |
| categoryId                       | → Category        |                                                     |
| name, slug (unique), description | String            |                                                     |
| priceCentavos                    | Int               | > 0                                                 |
| stock                            | Int               | ≥ 0                                                 |
| imageUrls                        | String[]          |                                                     |
| commissionRateBps                | Int               | Within settings min/max                             |
| isActive                         | Boolean           | Merchant or admin can deactivate                    |
| adminDeactivatedAt               | DateTime?         | Set when an admin deactivates (US-34)               |
| activeBeforeAdmin                | Boolean?          | Merchant's own isActive, restored on admin activate |

- Merchant products (US-08) at `/merchant/products` (list with All/Active/Inactive tabs), `/merchant/products/new` and `/merchant/products/[id]/edit`. Every page and action calls `requireMerchant()` (APPROVED only, read from the database). Products are changed only with `where: { id, merchantId }`; another merchant's product id is "not found", the same as a missing one.
- Admin products (US-34, FR-ADM-04): `/admin/products` (sidebar Products) lists every store's products by name, 20 per page, with search by name (contains, ignoring case, `%` and `_` searched as text, at most 100 characters). An admin deactivates any product (active, or already hidden by its merchant) with a confirm: one `UPDATE` saves the merchant's own `isActive` in `activeBeforeAdmin`, sets `isActive = false` and `adminDeactivatedAt`, guarded on `adminDeactivatedAt` being null. Only an admin activates it again, and only while `adminDeactivatedAt` is set (Product Owner decision, Dec 22): `isActive` goes back to `activeBeforeAdmin`, so a product its merchant had hidden stays hidden (US-34 security review). The merchant's activate is guarded on `adminDeactivatedAt` being null, and the check `products_admin_deactivated_check` (`admin_deactivated_at IS NULL OR is_active = false`) makes sure nothing else can show it. The merchant's list shows "Deactivated by admin" with no Activate. Each change logs the admin id and product id (`setProductActiveByAdmin` in `server/services/admin-products.ts`).
- Products are deactivated, never deleted (order items point at them). The store shows only `isActive` products of `APPROVED` merchants (`visibleProduct` in `src/lib/products.ts`): lists, product pages, cart and checkout.
- `slug` is set once from the name (`-2`, `-3`… when taken) and never changes, so shared links keep working.
- Store page (US-37, FR-MER-09): `/store/[slug]` (public) shows an `APPROVED` store's name, description and visible products, 12 per page, newest first, with the same `?page=` rules as the product list. `getStoreBySlug` in `src/lib/products.ts` selects only the id, store name, slug and description; the contact and GCash numbers are never read (Product Owner decision, Dec 22). Pending, rejected, suspended and unknown stores are 404. The page has no `loading.tsx`, so a hidden store returns a real 404 status (a streamed page keeps 200). The product page's store name links here (`storeHref`).
- Store profile (US-38): `/merchant/store` (sidebar Store) shows the store name and link (read-only) and edits the description, contact number and GCash number with the application rules (`storeProfileSchema`, `.strict()`, so a form with the store name, slug, status or any other field is refused). The page and `updateStoreProfileAction` call `requireMerchant()`; the merchant id comes from the session only. `updateStoreProfile` in `server/services/merchant-store.ts` updates only a row that is still `APPROVED` (a suspension made meanwhile wins) and never touches payouts: an open request keeps the GCash number copied when it was sent, so a new number applies to the next request. A GCash change saves `gcashChangedAt` and is logged with the user and merchant ids, never the number; the row is locked (`FOR UPDATE`) before the old number is compared, so two saves at once compare correctly. Security review L1 (Product Owner chose option c): a stolen session could change the number and then ask for a payout, so `/admin/payouts` flags an open merchant request with "GCash changed <date>" when the number changed within 7 days before the request or after it (`isRecentGcashChange` in `server/domain/payout.ts`); the admin checks with the merchant before paying. No re-login is asked. The contact number is not shown on the store page.
- Smart search (US-11b, `src/lib/products.ts`, rules in `src/server/domain/search.ts`): the search is split into words (at most 8) and every word must match, in any order. A word matches when it is in the product name, category, store name or description as written (any case; `%` and `_` are text), or, for words of 4+ letters, when pg_trgm word similarity to the name, category or store name is at least 0.45 (small typos: "cerramic" finds "Ceramic Mug Set"). Only visible products. Relevance: per word, the best of name ×3, category ×2, store ×2 (strict word similarity) and description ×1 (as written), added up, plus 2 when the whole search is in the name and 1 more at its start. With a search the default sort is "Best match"; a chosen sort (newest, price) overrides it. Raw SQL through `$queryRaw` with parameters; the threshold is set per transaction (`set_config(..., true)`). No external service.
- Live suggestions (US-11b): `GET /api/search/suggest?q=…` (public) returns up to 6 best matches (slug, name, store, price, cover image, in stock) from 2 characters; shared caches keep an answer 30 seconds. The search box (`src/components/SearchForm.tsx`) asks 250 ms after the last key, cancels older requests and shows a combobox list (↑/↓, Enter, Esc) with "See all results".
- Price is typed in pesos and converted to centavos without floating point (₱1.00 to ₱999,999.99, at most 2 decimals). Stock is a whole number from 0 to 99,999. Commission is a percentage with at most 1 decimal, within the `Setting` min/max. Check constraints in the database: price > 0, stock ≥ 0, commission 0–10000, 1–5 images.
- Images: uploaded one per request through a server action (at most 4 MB; JPEG, PNG or WebP checked by the file's bytes; at least 800×800; at most about 40 megapixels), center-cropped and re-encoded as a 1200×1200 WebP with `sharp`, then stored in a public Vercel Blob store under `products/<merchantId>/`. Without Blob credentials in development they are written to `public/uploads/` (git-ignored). A product accepts only this merchant's uploaded images and the seeded `/images/products/<merchant-slug>/<product-slug>.webp` files. Removed images are deleted from Blob when the product is saved; uploads for a form that is never saved stay (no cleanup in v1).

**Profile pictures (US-03b):** uploaded through `uploadAvatarAction` (at most 2 MB; JPEG, PNG or WebP checked by the file's bytes; at least 256×256), center-cropped and re-encoded as a 512×512 WebP with `sharp`, and stored in the same Blob store under `avatars/<userId>/` (in development without Blob: `public/uploads/avatars/`). `User.image` holds the URL. The old picture is deleted after a replace or remove; the row is locked (`SELECT … FOR UPDATE`) so two uploads at once cannot leave a file behind. Only URLs in the user's own `avatars/<userId>/` folder are shown or deleted (`isOwnAvatarUrl`); otherwise the initials show. On Windows, `next dev` keeps local files it has served open, so deleting them fails there and they stay in the git-ignored folder.

**CartItem**: `id`, `userId`, `productId`, `quantity` — unique (`userId`, `productId`). Guest carts live in a cookie (product IDs and quantities only; the server reads prices and stock) until login (US-19).

- Cart (US-13) at `/cart`: a logged-in user's cart is in `CartItem`; a guest's is in the `jcb_cart` cookie (httpOnly, 30 days). On login and registration `moveGuestCartToAccount` moves the guest cart into the account cart (US-19): quantities of a product in both are added (never above stock or 10), hidden and out-of-stock products are skipped, new products are added up to 30, account lines are never lowered, and the cookie is cleared. A failure is logged and never blocks the login; the cookie stays for the next login. `src/lib/cart.ts` reads and writes either store; `buildCart` in `src/server/domain/cart.ts` groups items by merchant and computes subtotals and the total from database prices on every request. At most 10 units of one product (never above its stock) and 30 different products per cart, so the cookie stays under 4 KB. A quantity above the stock is shown lowered with a note; an out-of-stock item stays listed, counts for nothing, and can only be removed; a hidden product is left out.

**Order**

| Field                                        | Type                                            | Notes                                                        |
| -------------------------------------------- | ----------------------------------------------- | ------------------------------------------------------------ |
| id                                           | String                                          |                                                              |
| orderNumber                                  | String, unique                                  | e.g. `JCB-20261218-0001`                                     |
| customerId                                   | → User                                          |                                                              |
| status                                       | Enum `PENDING`, `PAID`, `CANCELLED`, `REFUNDED` |                                                              |
| totalCentavos                                | Int                                             | Calculated on the server                                     |
| affiliateId                                  | → AffiliateProfile?                             | Set from referral cookie at checkout; re-checked at payment  |
| shippingName, shippingAddress, shippingPhone | String                                          |                                                              |
| paymongoCheckoutId                           | String?, unique                                 | The payment provider's checkout id (simulated: `sim_…`)      |
| paidAt, cancelledAt, refundedAt              | DateTime?                                       |                                                              |
| refundedById, refundReference                | String?, String? (unique)                       | US-43: the admin who refunded and the GCash refund reference |

- Checkout (US-14) at `/checkout` (logged-in users; a guest logs in and returns, US-19 moves the cart). `placeOrderAction` reads the cart again on the server and refuses an empty cart, out-of-stock items and the buyer's own products (BR-03, `checkoutProblem` in `src/server/domain/checkout.ts`). The form sends only shipping details (name, address, PH mobile number) and the total the customer saw; if the server's total differs, nothing is saved and the page shows the new total. `createPendingOrder` (`src/server/services/orders.ts`) saves the `PENDING` order, one `AWAITING_PAYMENT` merchant order per merchant and the items (name, price, quantity, line total) in one transaction. The order number is the next of the day in Philippine time (`JCB-YYYYMMDD-0001`); a clash on the unique index retries with the next number. Stock is not reduced and the cart is kept until payment (US-16). The button is "Pay with GCash": after the order is saved, `startPayment` (`src/server/services/payments.ts`) asks the payment provider for a checkout, saves its id and sends the customer there (US-15). `/checkout/result?order=…` (their own orders only) shows "Waiting for confirmation" and re-renders every 3 seconds for about 2 minutes until a payment event changes the status.

- Order history (US-17) at `/account/orders`: the customer's own orders, newest first, 10 per page (order number, date and time in Philippine time, status, total). `/account/orders/[orderNumber]` shows the items grouped by merchant with each merchant order's status, the total and the shipping details. Queries filter on `customerId` (`src/server/services/orders.ts`), so another customer's order number is "not found". Item names and prices are the checkout snapshot. The account menu, the account page and the "Payment received!" page link here.

**MerchantOrder**

| Field                  | Type                                                                                | Notes                                  |
| ---------------------- | ----------------------------------------------------------------------------------- | -------------------------------------- |
| id                     | String                                                                              |                                        |
| orderId                | → Order                                                                             |                                        |
| merchantId             | → MerchantProfile                                                                   |                                        |
| status                 | Enum `AWAITING_PAYMENT`, `TO_SHIP`, `SHIPPED`, `DELIVERED`, `REFUNDED`, `CANCELLED` |                                        |
| subtotalCentavos       | Int                                                                                 |                                        |
| shippedAt, deliveredAt | DateTime?                                                                           | `deliveredAt` starts the return window |

**OrderItem** (values locked at payment, BR-09). Name, price, quantity and line total are saved at checkout; the four rate and split fields are null until the payment webhook fills them (US-16, US-24).

| Field                                                            | Type              |
| ---------------------------------------------------------------- | ----------------- |
| id, merchantOrderId, productId                                   | String            |
| productName                                                      | String (snapshot) |
| unitPriceCentavos, quantity, lineTotalCentavos                   | Int               |
| platformFeeBps, commissionRateBps                                | Int               |
| platformFeeCentavos, commissionCentavos, merchantEarningCentavos | Int               |

**MerchantEarning** (one per merchant order)

| Field           | Type                                           | Notes                         |
| --------------- | ---------------------------------------------- | ----------------------------- |
| id              | String                                         |                               |
| merchantId      | → MerchantProfile                              |                               |
| merchantOrderId | → MerchantOrder, unique                        |                               |
| amountCentavos  | Int                                            | Sum of item merchant earnings |
| status          | Enum `PENDING`, `APPROVED`, `REVERSED`, `PAID` |                               |
| approvedAt      | DateTime?                                      |                               |
| payoutId        | → Payout?                                      |                               |

**Commission** (one per merchant order with a valid referral)

| Field           | Type                    | Notes                                           |
| --------------- | ----------------------- | ----------------------------------------------- |
| id              | String                  |                                                 |
| affiliateId     | → AffiliateProfile      |                                                 |
| merchantOrderId | → MerchantOrder, unique | Approval follows that merchant order's delivery |
| amountCentavos  | Int                     |                                                 |
| status          | Enum (same as earnings) |                                                 |
| approvedAt      | DateTime?               |                                                 |
| payoutId        | → Payout?               |                                                 |

**Payout**

| Field                                    | Type                                  | Notes                                                 |
| ---------------------------------------- | ------------------------------------- | ----------------------------------------------------- |
| id                                       | String                                |                                                       |
| payeeType                                | Enum `MERCHANT`, `AFFILIATE`          |                                                       |
| merchantId / affiliateId                 | String?                               | Exactly one is set                                    |
| amountCentavos                           | Int                                   |                                                       |
| gcashNumber                              | String                                | Snapshot at request time                              |
| status                                   | Enum `REQUESTED`, `PAID`, `CANCELLED` | `CANCELLED` from US-42                                |
| reference                                | String?                               | Admin's GCash reference number                        |
| requestedAt, paidAt                      | DateTime                              |                                                       |
| cancelledAt, cancelReason, cancelledById | DateTime?, String?, String?           | US-42: when, why (shown to the payee) and which admin |

- Payouts (US-30, 31, 35): a request takes every `APPROVED` item without a payout, must reach `minPayoutCentavos`, and saves the GCash number; at most one `REQUESTED` payout per merchant and per affiliate (partial unique indexes). Marking it paid saves the admin's GCash reference and sets the payout and its items to `PAID`.
  - Request (US-30): at `/merchant/payouts` and `/affiliate/payouts`, owner only. The page shows the approved balance not yet requested, the GCash number, past requests (newest 50) and, when there is a balance and no open request, a "Request payout" button with a confirm dialog. `requestPayout` in `server/services/payouts.ts` runs one transaction: re-check the profile is `APPROVED`; insert the `REQUESTED` payout with the GCash number (the partial unique index refuses a second open request or a double submit); claim the items with one `updateMany` on `status: "APPROVED", payoutId: null`, so an item never joins two payouts; sum the claimed items and save the amount. The form sends the balance the payee saw (`expectedCentavos`); if the sum differs (an admin approved more meanwhile), nothing is saved and the payee is asked to refresh. A zero sum is refused. Each request logs the user id, payee id, payout id, amount and item count (no GCash number). Minimum (US-35): a sum below `minPayoutCentavos` (read from the settings inside the same transaction) is refused and nothing is saved; below it the page keeps the button visible but disabled, with how much more is needed. Requests saved before US-35 (Dec 20–21) may be below the minimum; US-31 still lets the admin pay them.
  - Mark paid (US-31): at `/admin/payouts` (sidebar Payouts), admin only. Open requests first, oldest first (at most 100), then the newest 50 paid ones with their reference. The admin sends the money in GCash, then clicks "Mark as paid" and enters the GCash reference (spaces dropped; 6–30 letters, digits or `-`). `markPayoutPaid` in `server/services/admin-payouts.ts` runs one transaction (from the US-30 security review): lock the payout row (`SELECT … FOR UPDATE`), so two admins or a refund wait for each other; refuse unless it is still `REQUESTED` (paid only once), the payee is still `APPROVED`, and every item in it is still `APPROVED` with a sum equal to `amountCentavos`; set the items to `PAID` with an `updateMany` guarded on `payoutId` and `status: "APPROVED"` (the count must match), so a `REVERSED` item never becomes `PAID`; then save the payout as `PAID` with the reference and `paidAt`. Security review fixes: the dialog first runs the same checks read-only (`checkPayout`, no lock) and shows "Ready to pay" or the reason, and the admin sends money only after "Ready"; the lock order is payout row `FOR UPDATE`, then the payee's profile `FOR SHARE`; items are also filtered by the payee; the reference is uppercased and unique (`payouts_reference_key`), so one transfer cannot settle two payouts; a refusal after sending tells the admin to keep the receipt. Each attempt logs the admin id, payout id, amount and reference, or the refusal reason with the reference. The payee sees the status and reference on their Payouts page and can request again. A payout that cannot be paid is cancelled (US-42).
  - Cancel (US-42, FR-ADM-08): next to "Mark as paid", "Cancel" opens a dialog that asks for a reason (5–200 characters, spaces collapsed, no `<` or `>`; the payee sees it). `cancelPayout` in `server/services/admin-payouts.ts` runs one transaction: lock the payout row `FOR UPDATE` first, as marking paid does, so a cancel and a payment of the same request wait for each other and only one wins; refuse unless it is still `REQUESTED`; lock its items `FOR UPDATE` in id order (the order a refund uses, so the two never deadlock); set `payoutId = null` on its earnings or commissions that are not `PAID` (guarded on this payout and payee), so the approved ones are back in the balance and a refund of their orders is no longer blocked; then save the payout `CANCELLED` with `cancelledAt`, `cancelReason` and `cancelledById` (check constraint `payouts_cancelled_check`). The amount stays as it was asked. The partial unique indexes cover only `REQUESTED`, so the payee may ask again. Each attempt logs the admin id, payout id, amount, released item count and reason, or the refusal. `/admin/payouts` lists the newest 20 cancelled requests with their reason; the payee's Payouts page shows "Cancelled" with the reason. Security review (Dec 23, after merge): "Mark as paid" on a cancelled request is refused as `CANCELLED`, not "already paid", and tells the admin not to send money (and, if it was sent, to keep the receipt and contact the payee); that attempt is logged as `payout.mark_paid_after_cancel`. The cancel dialog asks the admin to make sure no one sent the amount, and not to put phone or GCash numbers in the reason (it is logged). `cancelledById` is set to null if that admin account is deleted; the log line keeps who it was.
  - Affiliates also get `/affiliate/commissions` (all commissions, 10 per page); the affiliate dashboard shows the newest 5 with "See all".
- Refunds (US-32): full order only, `PAID` orders only, and only within the return window (US-44). Order and merchant orders → `REFUNDED`; earnings and commissions not yet `PAID` → `REVERSED` (one `updateMany` on `status: { not: "PAID" }` in the same transaction, so an approval running at that moment cannot leave an `APPROVED` item on a refunded order); `PAID` ones stay (warning). Stock is not put back. A refund is refused while any earning or commission of the order is in a `REQUESTED` payout (user decision, US-30 security review): otherwise the payee could be paid the full requested amount after the buyer got the money back. The check runs inside the refund transaction (`refundOrder` in `server/services/admin-orders.ts`, US-32): lock the order row `FOR UPDATE` and refuse unless it is still `PAID`; then lock the order's merchant earnings and commissions `FOR UPDATE` in id order; then refuse with `RETURN_WINDOW_CLOSED` when any merchant order was delivered `returnWindowDays` or more ago (US-44, `isReturnWindowClosed` in `server/domain/refund.ts`; the setting is read in the same transaction and the time is taken after the locks, fresh on a retry) or any locked item is `APPROVED` or `PAID` (`released` in `refundEffect`, US-44 security review L1: this holds through the row locks even if an approval with a later clock won the race); then refuse if any has a `payoutId` and is not `PAID` (it is in a `REQUESTED` payout). Locking the items, not the payouts, closes the gap of a payout request that commits after the payout ids were read: a request or a "mark as paid" either finished first (seen by the check) or waits on the item rows and then finds them `REVERSED`. No path locks items before the order. The payout paths and the approval lock an order's items in no fixed order, so on an order with several merchants a rare deadlock is possible: Postgres aborts one side, nothing is saved, and the refund retries once (15 s transaction timeout); the other side shows its usual "try again" (US-32 security review). The order (with `refundedAt`) and every merchant order become `REFUNDED` with no status condition, so a merchant's ship or deliver running at that moment waits and then finds the merchant order no longer `TO_SHIP` or `SHIPPED`. Page: the admin order page (US-39) shows each merchant order's earning and commission with its status, and a "Refund order" button on a `PAID` order. Its confirm dialog shows the total and, from the same rule (`refundEffect` in `server/domain/refund.ts`), either why it is blocked (no refund button) or a warning with the amount already paid out; after the refund the toast and the page repeat that warning. The admin returns the money to the buyer in GCash (payments are simulated). Each attempt logs the admin id, order id and number, reversed and paid counts, or the refusal reason.
  - Refund record (US-43): the admin returns the money to the buyer in GCash first, then enters the GCash reference in the refund dialog (same rules as a payout reference: spaces dropped, uppercased, 6–30 letters, digits or `-`; `gcashReferenceSchema` in `src/lib/validation/gcash-reference.ts`). The refund transaction saves `refundedById` (the admin, from the session) and `refundReference` with the order; the unique index `orders_refund_reference_key` refuses a reference already used on another refund, which stays in the dialog as a field error. A refused refund tells the admin to keep the receipt (the attempt is logged with the reference). The admin order page shows "Refunded <date> by <admin> · GCash reference <ref>". Orders refunded before US-43 keep both fields empty. `refundedById` becomes null if that admin account is deleted; the log line keeps it.
  - US-43 security review (Dec 23): no Critical or High. M1 fixed: the refund dialog first runs a read-only check (`checkRefund` / `checkRefundAction`, same rules as the refund, no locks) and shows "Ready to refund: send ₱X …" or the reason, like the payout check; with less than 15 minutes of return window left it refuses to start. A refused or failed refund tells the admin to keep the receipt and tell the other admins, and that the merchant's earning must not be approved for payout until it is settled; both log lines carry the reference. L1 fixed: only a unique violation on `orders_refund_reference_key` is reported as a reused reference. L2 fixed: a refund refuses a reference already saved on a payout, and "Mark as paid" refuses one saved on a refund (checked in the transaction; the error says "another payout or a refund"). L3 fixed (reference in the failure log). L4 accepted: the unique index is built without `CONCURRENTLY` (small table). The check renews the session cookie, so Next.js refreshes the order page behind the dialog; the page therefore always renders `RefundOrderButton` and passes `refundable`, which hides only the button, so an open dialog keeps showing the reason (fixed Dec 25). `RecordRefundButton` works the same way (TS-12b).
  - Return window (US-44, Product Owner decision Dec 22): 24 hours after delivery (`returnWindowDays` = 1, migration `20261222120000_return_window_24_hours`). An order's window ends `returnWindowDays` after its first delivered merchant order (`returnWindowEnd`); with nothing delivered there is no end yet. The same moment makes the items approvable (`returnWindowCutoff`), so a refundable order has no `APPROVED` or `PAID` item: the merchant carries a refund (the earning is reversed) and the platform never pays one out of its own money. After the window there is no refund and no override: the admin order page shows "Return window ended … No refund." instead of the button, the dialog says when the window ends, and the server refuses with `RETURN_WINDOW_CLOSED`. A delivery saved while a refund runs is dated now, so it can only keep the window open. The payout-request check and the paid-out warning stay as a second guard; the warning still shows on orders refunded before US-44. Accepted by the Product Owner (US-44 security review, Sprint 4 doc; US-45 later lets the buyer start the window): a fake delivery also closes the window, and on an order with several merchants the first delivery closes it for the whole order.
- Approval (US-29): by an admin at `/admin/earnings`, one or all listed (oldest delivery first, at most 100); eligible means `PENDING`, merchant order `DELIVERED` at least `returnWindowDays` ago, order still `PAID` (not refunded), payee (merchant or affiliate) still `APPROVED`. The same condition, with the current return window, guards the approving `updateMany` (`approveItems` in `server/services/earnings.ts`), so a stale page approves nothing else. Each row shows the shipped and delivered dates; a delivery within 48 hours of shipping is flagged (`isFastDelivery` in `server/domain/earnings.ts`) and left out of "Approve all", so it is approved one by one, as is a commission flagged as a possible self-referral (TS-12b, section 4.2). Each approval logs the admin id and item ids. No scheduled job.
- Settings (US-33): at `/admin/settings`, percents with up to 2 decimals (products too). Fee 0–50%; 0 ≤ min ≤ default ≤ max ≤ 50%; fee + max ≤ 100%, also enforced by database checks (`settings_commission_range`, `settings_rate_limits`); a product commission is at most 50% in the database too (`products_commission_check`), so fee + product rate never passes 100% at payment. Saved with one `updateMany` guarded on the `updatedAt` the admin saw (millisecond range, since the column holds microseconds), so two admins never overwrite each other; each save logs the admin id and the new rates. New rates apply to orders paid afterwards; products outside a new range keep their rate until edited, when the form asks for a rate in range.

**ReferralClick**: `id`, `affiliateId`, `visitorHash` (hashed IP + user agent), `ipHash` (hashed IP, null for older clicks), `landingPath`, `createdAt`

**LoginThrottle** (US-02, NFR-SEC-09): `id`, `key` (unique; `email:<hmac>`, `ip:<hmac>` or `register:<hmac>` (TS-09), HMAC-SHA256 with `BETTER_AUTH_SECRET`), `attempts`, `windowStart`, `lockedUntil?`, `createdAt`, `updatedAt`. Rules live in `server/domain/login-throttle.ts`; writes use compare-and-swap (update only if the row is unchanged) instead of a long transaction.

**WebhookEvent** (audit + idempotency)

| Field      | Type                                  | Notes                                                                       |
| ---------- | ------------------------------------- | --------------------------------------------------------------------------- |
| id         | String, PK                            | Payment event ID — a duplicate insert fails, so the event is processed once |
| type       | String                                |                                                                             |
| payload    | Json                                  |                                                                             |
| status     | Enum `PROCESSED`, `IGNORED`, `FAILED` |                                                                             |
| error      | String?                               |                                                                             |
| receivedAt | DateTime                              |                                                                             |

**Setting** (single row)

| Field                               | Default      |
| ----------------------------------- | ------------ |
| platformFeeBps                      | 500 (5%)     |
| defaultCommissionBps                | 1000 (10%)   |
| minCommissionBps / maxCommissionBps | 500 / 3000   |
| attributionDays                     | 30           |
| returnWindowDays                    | 1 (24 hours) |
| minPayoutCentavos                   | 50000 (₱500) |

### 3.4 Key indexes

- `Product (isActive, categoryId)`, `Product (merchantId)`, `Product (name)`
- Trigram (GIN, `gin_trgm_ops`, extension `pg_trgm`) on `Product (name)` and `Product (description)` for smart search (US-11b)
- `Order (customerId, createdAt)`, `MerchantOrder (merchantId, status)`
- `Commission (affiliateId, status)`, `MerchantEarning (merchantId, status)`
- `ReferralClick (affiliateId, createdAt)`, `ReferralClick (visitorHash, affiliateId, createdAt)`, `ReferralClick (ipHash, createdAt)`

---

## 4. Key Flows

### 4.1 Checkout and GCash payment

```mermaid
sequenceDiagram
    actor C as Customer
    participant A as jcbstore
    participant DB as Database
    participant P as Simulated GCash

    C->>A: Checkout (shipping details)
    A->>DB: Read cart, prices, stock (server side)
    A->>DB: Create Order PENDING + MerchantOrders + OrderItems
    A->>P: Create checkout session (GCash, orderId in metadata)
    P-->>A: checkout URL
    A-->>C: Redirect to the simulated GCash page
    C->>P: Pay with GCash (test page)
    P-->>C: Redirect to /checkout/result
    C->>A: View result page ("Waiting for confirmation")
    P->>A: Webhook: payment paid
    A->>A: Verify signature
    A->>DB: Insert WebhookEvent (stop if duplicate)
    A->>DB: Transaction: stock, PAID, locked values, earnings, commissions
    C->>A: Result page refreshes → "Paid"
```

**Payment confirmation transaction** (all or nothing):

1. Load the order; continue only if status is `PENDING`
2. For each item, reduce stock only if `stock >= quantity` (conditional update). If any item fails, flag the order for refund (FR-ORD-11) and stop
3. Read current settings; compute the split for every item (section 4.3) and save locked values on `OrderItem`
4. Order → `PAID`; merchant orders → `TO_SHIP`
5. Create one `MerchantEarning` per merchant order (`PENDING`)
6. If the order has a valid affiliate, create one `Commission` per merchant order (`PENDING`)
7. Remove the bought products from the customer's cart (products added later stay)

Steps 5 and 6 are added by US-24 (Sprint 3); Sprint 2 (US-16) builds steps 1–4 and 7.

Failed or expired payment → order `CANCELLED`, merchant orders `CANCELLED`. Stock is never reduced before payment.

**Unpaid orders expire (TS-12b, Product Owner decision Dec 25):** an order still `PENDING` 24 hours after it was placed is cancelled with its merchant orders (`expireUnpaidOrders` in `src/server/services/expire-orders.ts`, `UNPAID_ORDER_HOURS`). A Vercel Schedule named `expire-orders` (`vercel.json`) runs `src/app/api/jobs/expire-orders/route.ts` every hour, so an order is cancelled about 24 to 25¼ hours after it was placed (Vercel may start a run up to 15 minutes late). The function's `schedule/v1beta` trigger makes it private on Vercel (no public URL, no secret); under `next dev` it is an ordinary route, which the e2e test uses. A schedule is active in production and starts inactive on previews. Each update changes only an order still `PENDING`, so a payment at the same moment either wins or is recorded as `ORDER_CLOSED` to be returned. Runs are safe to repeat; a failed run is not retried, the next hour catches up. No stock is given back because a `PENDING` order holds none. An order with a `FAILED` paid event is not cancelled: its money arrived and the next delivery may still pay it.

**Simulated GCash (US-15, US-16):** payments are simulated so the demo never depends on a payment account. `PaymentProvider` (`src/server/payments/`) has one method used by checkout, `createCheckout(order)`, which returns the page to send the customer to and the provider's checkout id (saved in `paymongoCheckoutId`). The simulated provider sends the customer to `/checkout/pay/[checkoutId]`, a test page (no real money) that only the order's customer can open while the order is `PENDING`. The page and its action work only while `PAYMENT_PROVIDER` is `simulated`, so adding a real gateway closes them. "Pay" and "Cancel" (US-16) build a payment event (one fixed event id per checkout and outcome, so a double click is a duplicate), sign it with HMAC-SHA256 and `PAYMENT_WEBHOOK_SECRET`, and give it to the same webhook handler that `POST /api/webhooks/payment` uses; the handler is called in-process because previews are behind Deployment Protection, which blocks the app calling its own URL. A real gateway (PayMongo) can be added as another provider; its webhook would post to the same route.

**Payment webhook (US-16):** `handlePaymentWebhook` (`src/server/services/payment-webhook.ts`) serves `POST /api/webhooks/payment` and the simulated page.

- **Signature:** header `x-payment-signature: t=<unix seconds>,v1=<hex>`, where `v1` is HMAC-SHA256 of `"<t>.<raw body>"` with `PAYMENT_WEBHOOK_SECRET` (`src/server/payments/signature.ts`). Compared in constant time; more than 5 minutes off is refused (replay). Missing secret, bad signature → 500 / 401, logged, nothing stored. A signed body that is not a payment event (`src/server/payments/events.ts`: `payment.paid`, `payment.failed`, `payment.expired`, each with `checkoutId`, `amountCentavos` and currency `PHP`) → 400. Bodies over 64 KB → 413.
- **Rate limit (TS-12b):** after 20 refused requests (bad signature or body too big: 401, 413) from one IP in a minute, the rest get 429 with `Retry-After: 60` before the body is read (`src/server/services/webhook-throttle.ts`). Correctly signed events never count, so a real provider is not slowed down. The counter is in memory per server instance, not in the database: refusing a request costs no database work, so counting it there would cost more. A limit across all instances would be a Vercel Firewall rule.
- **Idempotency:** the `WebhookEvent` row is written first, inside the same transaction as the changes. The same event again → `duplicate`, nothing changes; two deliveries at the same moment → the unique id makes one wait and then see the other; it answers `duplicate` only if the other finished, and 500 if it failed, so the provider keeps sending it. A `FAILED` event may be processed again, but only by one retry (conditional update), and storing a failure never overwrites an event another delivery already processed. Every stored event keeps its payload and result (`PROCESSED`, `IGNORED`, `FAILED` with the error).
- **Paid:** only a `PENDING` order changes (a conditional update that also locks the row). The amount paid must equal the order total, and every product must still be active with an `APPROVED` merchant. Items are handled in product-id order so two payments never lock rows in opposite order (no deadlock). Stock is reduced only where `stock >= quantity`; platform fee rate (from `Setting`) and the product's commission rate are locked on each item with the split from `splitOrder` (`src/server/domain/split.ts`, section 4.3). The order's affiliate is checked again (`validReferral`: still `APPROVED` and not the buyer); if it no longer counts, `Order.affiliateId` is cleared. Each merchant order gets one `PENDING` `MerchantEarning` and, when its items earn the affiliate more than 0, one `PENDING` `Commission` (US-24); items of a store the affiliate owns earn no commission. The unique `merchantOrderId` keeps a repeated event from adding a second one.
- **Cannot apply (stock ran out, FR-ORD-11; product no longer on sale; wrong amount):** the whole transaction is undone; then, in one new transaction (`recordFailure`), the event is stored `FAILED` with the reason, the money is saved as an `UnappliedPayment` to be returned, and the order is cancelled (US-41, see below).
- **Unknown checkout id:** a paid event whose checkout id is on no order is stored `FAILED`, logged and answered 500 (it was ignored before the US-41 post-merge review).
- **Payments to check (TS-12b, US-41 review L3):** `/admin/orders` lists the oldest 50 paid events that are `FAILED` and have no `UnappliedPayment`, with amount, reason, checkout id, event id and the order if there is one (`listFailedPayments`); the dashboard shows how many. An event leaves the list when the provider's retry succeeds. There is no way to dismiss one, so a simulated payment that fails stays listed. The queries for this list and for expired orders have no index of their own; add partial indexes if the tables grow (security review L6).
- **Unapplied payments (US-41, FR-ORD-11; PO decision Dec 23: flag + record; reworked after the security review):** every signed `payment.paid` event for one of the shop's orders that was received but not applied is one `UnappliedPayment` row (`eventId` unique, `orderId`, `amountCentavos` received, `reason` enum `STOCK_OUT` / `NOT_ON_SALE` / `WRONG_AMOUNT` / `ORDER_CLOSED`, `detail` for the admin, `receivedAt`, then `refundedAt`, `refundedById`, `refundReference` unique; CHECK amount ≥ 0 and refund date with reference). A paid event that cannot apply is recorded in the `recordFailure` transaction, which locks the event row first and saves nothing if another delivery of the same event was applied meanwhile (so a payment is never both applied and owed back), then locks the order and works whatever its status (so a cancel at the same moment cannot hide it); a still `PENDING` order is cancelled with its merchant orders, so it can never be paid again or by a retry after a restock. If recording fails the webhook answers 500 so the provider sends the event again. A paid event for an order no longer `PENDING` (cancelled, paid by another event, refunded) is recorded as `ORDER_CLOSED` in the event's transaction. A resent or retried event adds no second row. Log line `payment.unapplied`.
  - Admin: the dashboard shows "N payments need a refund"; `/admin/orders` lists open ones first ("Needs refund", oldest first) and badges their orders; the order page lists "Payments to return" with amount, date, detail and payment event id, and "Record refund" per payment. Its dialog runs a read-only check (`checkUnappliedRefund`) and shows "Ready to refund: send ₱X …"; the admin returns the money in GCash and enters the reference. `recordUnappliedRefund` (`src/server/services/unapplied-payments.ts`) locks the row, refuses one already returned (a second admin) and a reference used anywhere else, and saves date, admin and reference; the order is not changed. A payment made on the simulated GCash page (known from the order's checkout id, not from the current `PAYMENT_PROVIDER`) is marked simulated on the list, the order page and the dialog, which say not to send GCash.
  - One GCash reference settles one thing: `isGcashReferenceUsed` (`src/server/services/gcash-references.ts`) checks payouts, order refunds and returned payments in the saving transaction of all three paths, after taking an advisory lock on the reference that is held until the transaction ends (two admins saving one reference in different tables wait for each other), plus each table's unique index.
  - Buyer: the checkout result, order list and order page say "Order could not be completed" / "Refund in progress" with the amount and a reason chosen from `reason` (never a product name; `unappliedPaymentNotice`), then when it was returned. "Refund in progress" shows beside the order status, never in place of it, and every such payment is listed.
- **Failed or expired:** a `PENDING` order and its merchant orders → `CANCELLED`; stock and cart are untouched.

### 4.2 Referral tracking and attribution

```mermaid
sequenceDiagram
    actor V as Visitor
    participant A as jcbstore
    participant DB as Database

    V->>A: Open any page with ?ref=MARIA01
    A->>A: Client sends code to /api/referrals/click
    A->>DB: Is MARIA01 an APPROVED affiliate?
    alt valid and not rate-limited
        A->>DB: Insert ReferralClick (hashed visitor)
        A-->>V: Set signed cookie jcb_ref=MARIA01.time.signature (30 days, httpOnly)
    else invalid
        A-->>V: Ignore
    end
    V->>A: Checkout later
    A->>A: Read jcb_ref cookie (signature, 30 days) → set Order.affiliateId
    Note over A: At payment the affiliate is checked again:<br/>still APPROVED and not the buyer
```

- **Last click wins:** a new valid code overwrites the cookie
- **Self-referral:** if the affiliate's `userId` equals the buyer, no commission
- **Own products:** no commission on items of a merchant owned by the referring affiliate
- **Rate limit:** max 1 counted click per visitor per affiliate per day (Philippine time; US-26); extra clicks still update the cookie but are not recorded. At most 20 recorded clicks per visitor per day across all affiliates (US-23)
- The client removes `?ref=` from the address bar after sending it, so reloads and copied links do not count again
- Clicks go to `POST /api/referrals/click` (same-origin only, always 204). The visitor hash is an HMAC-SHA256 of IP and user agent with `REFERRAL_HASH_SALT` (32+ characters); `ipHash` (the IP alone) caps recorded clicks at 100 per IP per day, whatever user agent a script sends. Parallel clicks from one IP take turns through a transaction-scoped advisory lock that is only tried (`pg_try_advisory_xact_lock`): a click that finds it taken is not recorded, so a burst cannot hold database connections. The `jcb_ref` cookie lasts `Setting.attributionDays` and is deleted on logout; it is set only for an approved code, so the endpoint shows which codes are approved (accepted: codes are shared anyway)
- Checkout (`placeOrderAction`) sets `Order.affiliateId` from the cookie when the code is an approved affiliate's and not the buyer's (`referringAffiliateId`); a failed lookup never blocks the order
- **Signed cookie (TS-12b):** `jcb_ref` is `CODE.<click time, unix seconds>.<HMAC-SHA256>`, signed with `REFERRAL_HASH_SALT` (prefix `ref-cookie:`, compared in constant time). Checkout ignores a cookie with a wrong signature and a click older than the current `Setting.attributionDays`, so the window no longer depends on the browser. Cookies saved before TS-12b are unsigned and no longer count; changing the salt also ends every referral not yet used
- **Second account (TS-12b):** a self-referral through another account cannot be proven, so it is not blocked but flagged. `/admin/earnings` marks a commission "Possible self-referral" with the reason: the order's phone, or a number on the buyer's own merchant or affiliate profile, is the affiliate's (GCash number, store numbers, or the phone on one of their newest 50 paid orders), the order's address is on one of those orders (ignoring case and punctuation), or both accounts have a stored login from the same IP and browser, newest 100 each (`selfReferralSignals` in `server/domain/referral.ts`). Family members and shared networks can match. Known limit (security review M1): logging out deletes the login row, so the device match misses someone who logs out of one account before using the other in the same browser; a kept login-device history is in the backlog's Future list. Flagged commissions are left out of "Approve all"; the page gets only the reasons, never the phone, address or IP

### 4.3 Money split (per order item)

```
lineTotal          = unitPrice × quantity
platformFee        = floor(lineTotal × platformFeeBps / 10000)
commission         = hasValidReferral ? floor(lineTotal × commissionRateBps / 10000) : 0
merchantEarning    = lineTotal − platformFee − commission
```

**Example:** ₱1,000 item, 5% fee, 10% commission, with referral

- lineTotal = 100000 centavos
- platformFee = 5000 (₱50)
- commission = 10000 (₱100)
- merchantEarning = 85000 (₱850)

Rounding always goes **down** for the fee and commission, so the merchant gets any remainder and the three parts always add up exactly to `lineTotal`. This must be a unit-tested property.

### 4.4 Earnings lifecycle

```mermaid
stateDiagram-v2
    [*] --> PENDING: order paid
    PENDING --> APPROVED: admin approves, 7+ days after DELIVERED
    PENDING --> REVERSED: order refunded
    APPROVED --> REVERSED: order refunded before payout
    APPROVED --> PAID: payout marked paid
    PAID --> [*]
    REVERSED --> [*]
```

### 4.5 Merchant order lifecycle

`AWAITING_PAYMENT` → `TO_SHIP` → `SHIPPED` → `DELIVERED`
Side exits: `CANCELLED` (payment failed), `REFUNDED` (admin refund).
Status only moves forward; the merchant cannot skip or go back. `DELIVERED` needs `shippedAt` at least 24 hours earlier, so a merchant cannot start the return window the moment an order is paid (US-27 security review). Merchants update only their own merchant orders of a `PAID` order, with the status they saw as a guard (`advanceMerchantOrder`).

Merchant dashboard (US-28, FR-MER-07) at `/merchant`: sales are the subtotals of the merchant's own merchant orders whose order is `PAID` (unpaid, cancelled and refunded orders left out), "To ship" counts `TO_SHIP` merchant orders, earnings are summed by status (pending, approved, paid, reversed), and the five oldest `TO_SHIP` orders (oldest payment first) link to their pages, with "See all" to `/merchant/orders`. `getMerchantStats` in `server/services/merchant-dashboard.ts`; every query filters on the merchant's id.

Admin dashboard (US-36, FR-ADM-10) at `/admin` (sidebar Dashboard), admin only: total sales (order totals of `PAID` orders, so unpaid, cancelled and refunded orders are left out), platform fees (the locked `platformFeeCentavos` of those orders' items), paid orders, approved merchants and affiliates, owed (every `APPROVED` merchant earning and commission, split by merchants and affiliates; it includes items already in an open request) and open payout requests (count and requested amount), with a link to `/admin/payouts`. No platform-loss figure: since US-44 a refund is refused once an item is approved or paid. `getAdminStats` in `server/services/admin-dashboard.ts`; the page and its skeleton are in the `(dashboard)` route group so other admin pages keep their own loading.

---

## 5. Security Design

| Concern           | Design                                                                                                                                                                                                                                                                                                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Authentication    | Better Auth sessions (httpOnly cookies); passwords hashed                                                                                                                                                                                                                                                                                                                            |
| Login brute force | `loginAction` counts each attempt before checking the password: 3 failed per email or 10 per IP lock login for 15 min. There is no `/api/auth` HTTP route (TS-09): every auth call is a server action using `auth.api`, so the lock cannot be skipped, and names and pictures change only through server actions. One generic message for wrong email or password                    |
| Sign-up limit     | `registerAction` counts each new account per IP before creating it: at most 5 per hour, in `LoginThrottle` (key `register:<hmac>`). A sign-up that creates no account gives its place back (TS-09)                                                                                                                                                                                   |
| Authorization     | Helpers `requireUser`, `requireAdmin`, `requireMerchant`, `requireAffiliate` (redirect) called at the start of every page and server action; route handlers use `apiRequire*` (401 no session, 403 wrong role/profile). Guards read the session from the database (no cookie cache). Rules in `server/domain/access.ts`. `proxy.ts` is only a first filter (session cookie present). |
| Ownership         | Every merchant/affiliate query filters by the current profile ID (e.g. `where: { id, merchantId }`)                                                                                                                                                                                                                                                                                  |
| Input             | Zod schema for every form and route; reject unknown fields                                                                                                                                                                                                                                                                                                                           |
| Money             | Calculated only in `server/domain/`; client sends IDs and quantities only, never prices                                                                                                                                                                                                                                                                                              |
| Payments          | Webhook signature verified with `PAYMENT_WEBHOOK_SECRET` (HMAC-SHA256); idempotent through `WebhookEvent.id`; redirect page never changes order status                                                                                                                                                                                                                               |
| Referral fraud    | Approved-only codes, self-referral blocked, second accounts flagged, signed referral cookie, click rate limit, hashed visitor IDs                                                                                                                                                                                                                                                    |
| Clickjacking      | `Content-Security-Policy: frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN` on every response (`next.config.ts`, TS-12b)                                                                                                                                                                                                                                                     |
| Other headers     | `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, no `X-Powered-By` (`next.config.ts`, TS-09)                                                                                                                                                                                                                                                   |
| Secrets           | Environment variables only (section 7); `.env*` ignored by git                                                                                                                                                                                                                                                                                                                       |
| Sensitive fields  | `gcashNumber`, shipping details, and personal information (date of birth, marital status) shown only to owner, the related merchant (shipping), and admin                                                                                                                                                                                                                            |

---

## 6. Pages and Access

| Route                                                          | Access                       |
| -------------------------------------------------------------- | ---------------------------- |
| `/`, `/products`, `/products/[slug]`, `/store/[slug]`, `/cart` | Public                       |
| `/api/search/suggest`                                          | Public (read-only)           |
| `/login`, `/register`                                          | Logged-out users             |
| `/forgot-password`                                             | Public ("Coming soon")       |
| `/account/*`, `/checkout/*`                                    | Logged-in users              |
| `/merchant/*`                                                  | Approved merchant            |
| `/affiliate/*`                                                 | Approved affiliate           |
| `/admin/*`                                                     | `ADMIN`                      |
| `/api/webhooks/payment`                                        | Payment provider (signature) |

---

## 7. Environment Variables

| Name                     | Used for                                                            | Where                                         |
| ------------------------ | ------------------------------------------------------------------- | --------------------------------------------- |
| `DATABASE_URL`           | Pooled DB connection (app)                                          | Vercel (Neon)                                 |
| `DATABASE_URL_UNPOOLED`  | Direct DB connection (migrations)                                   | Vercel (Neon)                                 |
| `BETTER_AUTH_SECRET`     | Session signing                                                     | Vercel                                        |
| `BETTER_AUTH_URL`        | App base URL                                                        | Vercel (per environment)                      |
| `PAYMENT_PROVIDER`       | `simulated` (default); room for `paymongo` later                    | Vercel (optional)                             |
| `PAYMENT_WEBHOOK_SECRET` | Sign and verify payment webhook events (32+ random characters)      | Vercel, `.env.local` (from US-16)             |
| `REFERRAL_HASH_SALT`     | Hash visitor IPs                                                    | Vercel                                        |
| `SEED_DEMO_PASSWORD`     | Password of the seeded demo accounts (16+ characters in production) | Local; passed by hand when seeding production |
| `BLOB_READ_WRITE_TOKEN`  | Product image uploads (Vercel Blob)                                 | Vercel (Blob store)                           |

All names (without values) are listed in `.env.example`.

---

## 8. Testing Strategy

| Level       | Tool                          | What                                                                                  |
| ----------- | ----------------------------- | ------------------------------------------------------------------------------------- |
| Unit        | Vitest                        | Everything in `server/domain/`: money math, split, rounding, names, attribution rules |
| Integration | Vitest + test database branch | Webhook handler (success, failure, duplicate, bad signature), refunds, approvals      |
| Component   | React Testing Library         | Forms and key UI states                                                               |
| E2E         | Playwright                    | Register → buy from two merchants → pay; referral → order → commission                |
| Manual QA   | Jether                        | Acceptance criteria of every story                                                    |

CI (`.github/workflows/ci.yml`, on every pull request and on `master`): the `check` job runs Prettier (`format:check`; shadcn/ui files are ignored), lint, typecheck and the unit tests. The `e2e` job (TS-12) starts a throwaway Postgres 17 service, runs `prisma migrate deploy` and the seed, then the whole Playwright suite on `next dev` (2 retries on CI), with dummy secrets only: payments are simulated and uploads go to `public/uploads` without a Blob token. On failure the `test-results/` folder is kept as an artifact for 7 days.

---

## 9. Change Log

| Version | Date         | Change                                                                                                                                                                                                                                                                          | Reason                                                                                            |
| ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1.0     | Dec 9, 2026  | Initial system design                                                                                                                                                                                                                                                           | Based on SRS v1.1                                                                                 |
| 1.1     | Dec 9, 2026  | IDs changed from CUID to UUID v7 (native `uuid` type)                                                                                                                                                                                                                           | Product Owner decision: standard format, better PostgreSQL support                                |
| 1.2     | Dec 11, 2026 | Added `LoginThrottle` table, login brute-force lock, `/forgot-password` placeholder                                                                                                                                                                                             | US-02, NFR-SEC-09                                                                                 |
| 1.3     | Dec 12, 2026 | Route protection: `proxy.ts` cookie filter, server guards, API 401/403, profiles                                                                                                                                                                                                | US-04; "become affiliate" page moved from `/affiliate` to `/account`                              |
| 1.4     | Dec 12, 2026 | `/account/profile` edits first and last name (letters, spaces, `' ’ - .`, max 50 each); toasts (Sonner)                                                                                                                                                                         | US-03, FR-AUTH-03                                                                                 |
| 1.5     | Dec 12, 2026 | User gets `middleName`, `birthDate`, `maritalStatus`; profile form at `/account/profile`; personal information visible to owner and admins only                                                                                                                                 | US-03a, FR-AUTH-08                                                                                |
| 1.6     | Dec 13, 2026 | `Category` table (case-insensitive unique name, generated slug); `Product.category` text replaced by `categoryId` (Restrict); admin sidebar layout; production admin made with `npm run admin:promote` (no stored password)                                                     | US-05, FR-ADM-03                                                                                  |
| 1.7     | Dec 13, 2026 | Merchant application at `/account/become-merchant`; store name unique ignoring case; rejected applicants can apply again; admins cannot apply; mobile numbers stored as `09XXXXXXXXX`; `StatusBadge` follows docs/05 2.5                                                        | US-06, FR-MER-01, FR-MER-02                                                                       |
| 1.8     | Dec 13, 2026 | Merchant review: `/admin/merchants`, status transitions, `reviewedById`/`reviewedAt`, `rejectionReason` used as the status reason, no `MERCHANT` role                                                                                                                           | US-07, FR-ADM-01                                                                                  |
| 1.9     | Dec 13, 2026 | Merchant products: `/merchant/products`, `Product` gets `merchantId`, `imageUrls`, `isActive`, docs field names; `Setting` table (one row); images on Vercel Blob; store shows only active products of approved merchants                                                       | US-08, FR-MER-03/04/05                                                                            |
| 1.10    | Dec 14, 2026 | Seed (US-09): settings, categories, 6 merchants with owner accounts and 45 products from `docs/seed-data.md`; create-only and idempotent; no admin, customer or affiliate accounts; `npm run db:seed:production`                                                                | US-09, NFR-DATA-04                                                                                |
| 1.11    | Dec 14, 2026 | Profile pictures: 512×512 WebP in Blob under `avatars/<userId>/`, shown in the profile page and header (initials without one); `/api/auth/update-user` disabled                                                                                                                 | US-03b, FR-AUTH-09                                                                                |
| 1.12    | Dec 16, 2026 | Guest cart in a cookie; webhook builds earnings and commissions in Sprint 3; no cleanup job for unpaid orders; one webhook per environment (local tunnel and production, not preview)                                                                                           | Sprint 2 planning decisions                                                                       |
| 1.13    | Dec 16, 2026 | Legacy order tables replaced by `CartItem`, `Order`, `MerchantOrder`, `OrderItem`, `WebhookEvent`; `OrderItem` rate and split fields null until payment; legacy demo orders dropped                                                                                             | TS-14                                                                                             |
| 1.14    | Dec 16, 2026 | Vercel Functions run in `sin1` (Singapore), next to the Neon database                                                                                                                                                                                                           | Pages were slow: functions ran in `iad1` (US East), about 200 ms per query                        |
| 1.15    | Dec 16, 2026 | Cart: account cart in `CartItem`, guest cart in a cookie, grouped by merchant with server totals; 10 units per product, 30 products per cart                                                                                                                                    | US-13                                                                                             |
| 1.16    | Dec 16, 2026 | Guest cart moves to the account on login and registration (quantities added, within stock and limits; cookie cleared)                                                                                                                                                           | US-19                                                                                             |
| 1.17    | Dec 16, 2026 | Checkout: server-side cart check (empty, out of stock, own products), total check, `PENDING` order with merchant orders and items in one transaction, daily order numbers in Philippine time                                                                                    | US-14                                                                                             |
| 1.18    | Dec 16, 2026 | Payments: simulated GCash behind a `PaymentProvider` interface; `/api/webhooks/payment`; `PAYMENT_PROVIDER`, `PAYMENT_WEBHOOK_SECRET` replace the PayMongo variables                                                                                                            | Product Owner decision before US-15: an unactivated PayMongo account is deactivated after 30 days |
| 1.19    | Dec 16, 2026 | Pay with GCash: `startPayment`, simulated GCash page `/checkout/pay/[checkoutId]` (owner only, `PENDING` only), result page waits for confirmation                                                                                                                              | US-15                                                                                             |
| 1.20    | Dec 16, 2026 | Payment webhook: signature format and replay window, event stored in the same transaction, paid/failed effects, split per item, stock-out leaves the order `PENDING` with a `FAILED` event; only bought products leave the cart                                                 | US-16                                                                                             |
| 1.21    | Dec 17, 2026 | Payment webhook hardening: amount must equal the order total, products re-checked at payment, items locked in product-id order, safe retry and failure storing, 64 KB body limit, simulated page only while the provider is `simulated`                                         | Security review of US-16                                                                          |
| 1.22    | Dec 17, 2026 | Order history and detail at `/account/orders`, owner-only, 10 per page, Philippine time                                                                                                                                                                                         | US-17                                                                                             |
| 1.23    | Dec 17, 2026 | Smart search with pg_trgm (typos, more fields, any word order, relevance) and live suggestions at `/api/search/suggest`                                                                                                                                                         | US-11b                                                                                            |
| 1.24    | Dec 17, 2026 | Affiliate rules: who may apply, admin review, `MARIA01` codes, `?ref=CODE` links only, no commission on own products, click limits                                                                                                                                              | Sprint 3 planning decisions                                                                       |
| 1.25    | Dec 18, 2026 | Referral clicks (`/api/referrals/click`, hashed visitor, advisory lock, cookie from attribution days); checkout sets the order's affiliate; payment re-checks it and creates earnings and commissions; per-IP click cap, tried lock, cookie cleared on logout (security review) | US-23, US-24, US-26                                                                               |
| 1.26    | Dec 18, 2026 | Sprint 4 rules: payouts (all approved items, ₱500 minimum, one open request), full refunds without restock, manual approval after the return window, settings limits                                                                                                            | Sprint 4 planning decisions                                                                       |
| 1.27    | Dec 19, 2026 | Earnings approval at `/admin/earnings`: one or all listed, re-checked in the update, fast deliveries flagged                                                                                                                                                                    | US-29                                                                                             |
| 1.28    | Dec 20, 2026 | Admin settings at `/admin/settings`: rates with up to 2 decimals, database rate-limit check, version-guarded save                                                                                                                                                               | US-33                                                                                             |
| 1.29    | Dec 20, 2026 | Payout requests at `/merchant/payouts` and `/affiliate/payouts`: one transaction, confirmed amount must match; `/affiliate/commissions`                                                                                                                                         | US-30                                                                                             |
| 1.30    | Dec 21, 2026 | No refund while an item is in a `REQUESTED` payout; marking paid re-checks the payee and the item sum and never pays a `REVERSED` item                                                                                                                                          | Security review of US-30                                                                          |
| 1.31    | Dec 21, 2026 | Minimum payout: requests below `minPayoutCentavos` refused in the request transaction; disabled button with the amount still needed                                                                                                                                             | US-35                                                                                             |
| 1.32    | Dec 21, 2026 | Admin payouts page at `/admin/payouts`: mark paid with the GCash reference in one locked, re-checked transaction                                                                                                                                                                | US-31                                                                                             |
| 1.33    | Dec 21, 2026 | Mark paid: read-only check before sending, profile lock, payee filter, unique uppercased reference; refund lock order                                                                                                                                                           | Security review of US-31                                                                          |
| 1.34    | Dec 21, 2026 | Refunds: lock the order, then its earnings and commissions (not the payout rows); refund button, dialog and paid-out warning on the admin order page                                                                                                                            | US-32                                                                                             |
| 1.35    | Dec 21, 2026 | Merchant dashboard: sales from `PAID` orders only, orders to ship, earnings by status, five oldest orders to ship                                                                                                                                                               | US-28                                                                                             |
| 1.36    | Dec 22, 2026 | Admin products page; `Product.adminDeactivatedAt`, `activeBeforeAdmin`: only an admin activates what an admin deactivated                                                                                                                                                       | US-34; Product Owner decision                                                                     |
| 1.37    | Dec 22, 2026 | Return window 24 hours; refunds refused once it has passed (`RETURN_WINDOW_CLOSED`)                                                                                                                                                                                             | US-44; Product Owner decision                                                                     |
| 1.38    | Dec 22, 2026 | Admin dashboard totals at `/admin`: sales, fees and paid orders from `PAID` orders, approved members, owed, open payout requests                                                                                                                                                | US-36                                                                                             |
| 1.39    | Dec 22, 2026 | Public store page `/store/[slug]`: approved stores only, public fields only (no contact or GCash number), 12 products per page; product page links to it                                                                                                                        | US-37, FR-MER-09                                                                                  |
| 1.40    | Dec 22, 2026 | Store profile at `/merchant/store`: description, contact and GCash number (application rules, strict), approved merchants only; an open payout keeps its GCash number; `gcashChangedAt` flags open payouts on `/admin/payouts` (security review)                                | US-38                                                                                             |
| 1.41    | Dec 22, 2026 | CI runs Prettier and the full e2e suite against a throwaway Postgres                                                                                                                                                                                                            | TS-12, Sprint 4 retro                                                                             |
| 1.42    | Dec 23, 2026 | Admin cancels a stuck payout request with a reason: items released, payout `CANCELLED`                                                                                                                                                                                          | US-42, FR-ADM-08                                                                                  |
| 1.43    | Dec 23, 2026 | Refund saves the admin and the GCash refund reference (unique); the admin sends the money before refunding                                                                                                                                                                      | US-43, FR-ADM-06                                                                                  |
| 1.44    | Dec 23, 2026 | Each payment that cannot be applied is saved to be returned and its order cancelled; the admin records each refund with the GCash reference; buyer sees refund in progress                                                                                                      | US-41, FR-ORD-11                                                                                  |
| 1.45    | Dec 24, 2026 | Payment failure and its unapplied payment saved in one transaction; unknown checkout stored as failed; GCash reference locked across tables; simulated payments marked per payment; refund badge beside the order status                                                        | US-41 post-merge security review                                                                  |
| 1.46    | Dec 25, 2026 | The refund dialog stays open with its reason when the page refreshes behind it                                                                                                                                                                                                  | Flaky US-44 e2e test showed the bug                                                               |
| 1.47    | Dec 25, 2026 | Signed referral cookie with the click time; possible self-referrals flagged at approval; `frame-ancestors` header                                                                                                                                                               | TS-12b (Sprint 3 security review)                                                                 |
| 1.48    | Dec 25, 2026 | Unpaid orders cancelled after 24 hours by a Vercel Schedule; webhook rate limit; failed payments listed for the admin; error pages                                                                                                                                              | TS-12b part 2; Product Owner decision                                                             |
| 1.49    | Dec 30, 2026 | Sign-up limit of 5 accounts per IP per hour; `/api/auth` HTTP route removed; `nosniff` and `Referrer-Policy` headers                                                                                                                                                            | TS-09 security review                                                                             |
| 1.50    | Dec 30, 2026 | Demo activity seed (TS-13): `npm run demo:activity` plays 30 days through the services; checkout, payout request and click recording accept the date (only the seed passes it)                                                                                                  |
| 1.51    | Dec 30, 2026 | Store page speed and accessibility (TS-10): first card images load first, account menu in its own bundle, mono font not preloaded; axe checks in e2e                                                                                                                            |
