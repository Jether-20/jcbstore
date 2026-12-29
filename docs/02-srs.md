# Software Requirements Specification (SRS): jcbstore

|             |                                                              |
| ----------- | ------------------------------------------------------------ |
| **Project** | jcbstore — Multi-Merchant Marketplace with Affiliate Program |
| **Version** | 1.6                                                          |
| **Date**    | December 8, 2026                                             |
| **Author**  | Jether Bagor                                                 |
| **Related** | `01-project-charter.md` (v1.1)                               |

---

## 1. Introduction

### 1.1 Purpose

This document defines what jcbstore must do (functional requirements), how well it must do it (non-functional requirements), and the business rules it must follow. It is the source for the Product Backlog and for acceptance testing.

### 1.2 Scope

jcbstore is a general online marketplace where approved merchants sell products, customers pay with GCash, and affiliates earn commission on referred sales. Scope and out-of-scope items follow the Project Charter, Section 4.

### 1.3 Definitions

| Term                 | Meaning                                                                                             |
| -------------------- | --------------------------------------------------------------------------------------------------- |
| Customer             | A registered user who buys products                                                                 |
| Merchant             | An approved user who sells products on the platform                                                 |
| Affiliate            | An approved user who promotes products with a referral link and earns commission on resulting sales |
| Admin                | A user who runs the platform                                                                        |
| Platform fee         | The platform's cut of each item sale (percentage)                                                   |
| Order                | One checkout and one payment by a customer                                                          |
| Merchant order       | The part of an order that belongs to one merchant; fulfilled by that merchant                       |
| Referral code / link | A unique affiliate code (e.g. `MARIA01`) / a store URL with `?ref=CODE`                             |
| Attribution          | Linking an order to the affiliate who referred it                                                   |
| Attribution window   | How long a referral stays valid after a click (30 days)                                             |
| Return window        | Time after delivery to refund an order; then earnings can be approved (24 hours)                    |
| Webhook              | A signed server-to-server message from the payment provider confirming a payment (simulated GCash)  |
| Centavos             | Money stored as whole numbers (₱1.00 = 100)                                                         |

### 1.4 Priority (MoSCoW)

- **M** = Must have (required for launch)
- **S** = Should have (include if time allows)
- **C** = Could have (nice to have)

---

## 2. Overall Description

### 2.1 User Roles

| Role      | How it is given                 | Description                                                 |
| --------- | ------------------------------- | ----------------------------------------------------------- |
| Guest     | Not logged in                   | Browse products, add to cart                                |
| Customer  | Default for every account       | Check out, view orders, apply as merchant or affiliate      |
| Merchant  | Approved merchant application   | Sell and fulfill own products; keeps all customer abilities |
| Affiliate | Approved affiliate application  | Referral link and dashboard; keeps all customer abilities   |
| Admin     | Set by seed or by another admin | Runs the platform                                           |

A user account has a base role (`CUSTOMER` or `ADMIN`). Merchant and Affiliate are **separate profiles** linked to the account, each with its own status (`PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`). One user can be both a merchant and an affiliate.

### 2.2 Operating Environment

- Modern browsers (Chrome, Edge, Firefox, Safari), latest two versions
- Responsive: mobile (375px), tablet (768px), desktop (1280px+)
- Hosted on Vercel; database on Neon PostgreSQL; payments through a simulated GCash provider

### 2.3 Constraints

- Stack fixed by the Project Charter, Section 6
- Free tiers of Vercel and Neon; payments are **simulated** only (no real money, no payment account)
- GCash is the only payment method
- Launch by January 15, 2027

### 2.4 Assumptions

- Products, images, merchants, and demo accounts are sample data
- Currency is PHP (₱) only
- The platform receives all customer payments, then pays merchants and affiliates manually

---

## 3. Functional Requirements

### 3.1 Authentication and Accounts (AUTH)

| ID         | Requirement                                                                                                                                                                                                                                                                              | Priority |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-AUTH-01 | A guest can register with **email and password only**.                                                                                                                                                                                                                                   | M        |
| FR-AUTH-02 | On registration, the system suggests a first and last name from the email: the part before `@` is split on `.`, `_`, or `-` and capitalized (`john.doe@` → John Doe). If there is no separator, the whole part becomes the first name (`johndoe@` → Johndoe) and the last name is empty. | M        |
| FR-AUTH-03 | A user can edit their first and last name in their profile.                                                                                                                                                                                                                              | M        |
| FR-AUTH-04 | A user can log in and log out with email and password.                                                                                                                                                                                                                                   | M        |
| FR-AUTH-05 | Every new account gets the `CUSTOMER` role.                                                                                                                                                                                                                                              | M        |
| FR-AUTH-06 | Pages under `/account`, `/merchant`, `/affiliate`, and `/admin` are protected. Users without the right role or an approved profile are redirected.                                                                                                                                       | M        |
| FR-AUTH-07 | Passwords must be at least 8 characters.                                                                                                                                                                                                                                                 | M        |
| FR-AUTH-08 | A user can add personal information to their profile, all optional: middle name, date of birth (age 18 to 120), and marital status (Single, Married, Widowed, Legally separated, Annulled, Prefer not to say). Age is calculated from the date of birth and never stored.                | S        |
| FR-AUTH-09 | A user can upload, replace, and remove a profile picture (JPEG, PNG, or WebP, at most 2 MB). It is shown in their profile and the header account menu.                                                                                                                                   | S        |

### 3.2 Merchants (MER)

| ID        | Requirement                                                                                                                   | Priority |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-MER-01 | A customer can apply as a merchant with store name, store description, contact number, and GCash payout number.               | M        |
| FR-MER-02 | Merchant applications start as `PENDING` until an admin approves or rejects them.                                             | M        |
| FR-MER-03 | An approved merchant can create, edit, and deactivate their own products (name, description, price, stock, category, images). | M        |
| FR-MER-04 | A merchant can only see and edit their own products and orders.                                                               | M        |
| FR-MER-05 | A merchant sets the affiliate commission rate per product, within the admin's minimum and maximum.                            | M        |
| FR-MER-06 | A merchant sees a list of their merchant orders and can update status: `TO_SHIP` → `SHIPPED` → `DELIVERED`.                   | M        |
| FR-MER-07 | Merchant dashboard shows sales, orders, and earnings by status (pending, approved, paid).                                     | M        |
| FR-MER-08 | A merchant can request a payout of their approved, unpaid earnings.                                                           | M        |
| FR-MER-09 | Each merchant has a public store page listing their active products.                                                          | S        |
| FR-MER-10 | A merchant can edit their store profile.                                                                                      | S        |

### 3.3 Product Catalog (CAT)

| ID        | Requirement                                                                                                    | Priority |
| --------- | -------------------------------------------------------------------------------------------------------------- | -------- |
| FR-CAT-01 | Anyone can view a list of active products from approved merchants, with image, name, price, and merchant name. | M        |
| FR-CAT-02 | Anyone can view a product detail page with images, description, price, stock status, and merchant.             | M        |
| FR-CAT-03 | Products belong to one category; users can filter by category.                                                 | M        |
| FR-CAT-04 | Users can search products by name.                                                                             | M        |
| FR-CAT-05 | Product lists are paginated (12 per page).                                                                     | M        |
| FR-CAT-06 | Users can sort by newest and by price.                                                                         | S        |
| FR-CAT-07 | Out-of-stock products are shown but cannot be added to cart.                                                   | M        |
| FR-CAT-08 | Products of suspended merchants are hidden.                                                                    | M        |

### 3.4 Cart (CART)

| ID         | Requirement                                                                 | Priority |
| ---------- | --------------------------------------------------------------------------- | -------- |
| FR-CART-01 | Guests and customers can add products from different merchants to one cart. | M        |
| FR-CART-02 | The cart groups items by merchant.                                          | M        |
| FR-CART-03 | Users can change quantity and remove items; quantity cannot exceed stock.   | M        |
| FR-CART-04 | Cart shows subtotals per merchant and a grand total.                        | M        |
| FR-CART-05 | A guest cart is kept in the browser and moved to the account on login.      | S        |

### 3.5 Checkout, Payment, and Orders (ORD)

| ID        | Requirement                                                                                                                                                                                       | Priority |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-ORD-01 | Only logged-in users can check out.                                                                                                                                                               | M        |
| FR-ORD-02 | Checkout collects shipping name, address, and phone.                                                                                                                                              | M        |
| FR-ORD-03 | At checkout, the system creates an order with status `PENDING` and one merchant order per merchant.                                                                                               | M        |
| FR-ORD-04 | The customer pays with **GCash on a simulated payment page** (no real money) and is redirected back to the store. The payment step is behind a provider interface so PayMongo can be added later. | M        |
| FR-ORD-05 | An order becomes `PAID` **only** when a verified payment webhook event confirms payment. The redirect alone never marks an order paid.                                                            | M        |
| FR-ORD-06 | When paid: stock is reduced, item prices and rates are saved, and earnings and commissions are created.                                                                                           | M        |
| FR-ORD-07 | If payment fails or expires, the order becomes `CANCELLED`.                                                                                                                                       | M        |
| FR-ORD-08 | Prices and totals are calculated on the server, never from client data.                                                                                                                           | M        |
| FR-ORD-09 | Customers can view order history and details, including status per merchant order.                                                                                                                | M        |
| FR-ORD-10 | Order statuses: `PENDING`, `PAID`, `CANCELLED`, `REFUNDED`. Merchant order statuses: `TO_SHIP`, `SHIPPED`, `DELIVERED`, `REFUNDED`.                                                               | M        |
| FR-ORD-11 | If stock ran out between checkout and payment, the order is flagged for admin refund.                                                                                                             | S        |

### 3.6 Affiliate Program (AFF)

| ID        | Requirement                                                                                                        | Priority |
| --------- | ------------------------------------------------------------------------------------------------------------------ | -------- |
| FR-AFF-01 | A customer can apply as an affiliate with a short note on how they will promote, and a GCash payout number.        | M        |
| FR-AFF-02 | Applications start as `PENDING` until an admin approves or rejects them.                                           | M        |
| FR-AFF-03 | An approved affiliate gets a unique referral code and a copyable referral link (for the store or for any product). | M        |
| FR-AFF-04 | Visiting any page with `?ref=CODE` records a click and sets a 30-day referral cookie.                              | M        |
| FR-AFF-05 | Clicks from the same visitor on the same day count once.                                                           | S        |
| FR-AFF-06 | When an order is paid, it is linked to the affiliate in the referral cookie (last click wins).                     | M        |
| FR-AFF-07 | Affiliate dashboard shows clicks, referred orders, conversion rate, and earnings by status.                        | M        |
| FR-AFF-08 | Affiliate sees a list of commissions with date, product, amount, and status.                                       | M        |
| FR-AFF-09 | An affiliate can request a payout of their approved, unpaid balance.                                               | M        |
| FR-AFF-10 | Affiliate can filter dashboard stats by date range.                                                                | C        |

### 3.7 Money Split and Earnings (PAY)

| ID        | Requirement                                                                                                           | Priority |
| --------- | --------------------------------------------------------------------------------------------------------------------- | -------- |
| FR-PAY-01 | For each paid order item: **item total = price × quantity**.                                                          | M        |
| FR-PAY-02 | **Platform fee = item total × platform fee rate.**                                                                    | M        |
| FR-PAY-03 | **Affiliate commission = item total × product commission rate**, only if the order has a valid referral. Otherwise 0. | M        |
| FR-PAY-04 | **Merchant earning = item total − platform fee − affiliate commission.**                                              | M        |
| FR-PAY-05 | Merchant earnings and affiliate commissions start as `PENDING`.                                                       | M        |
| FR-PAY-06 | 7 days after a merchant order is `DELIVERED`, its earnings and commissions can become `APPROVED`.                     | M        |
| FR-PAY-07 | If an order is refunded, all its earnings and commissions that are not yet `PAID` become `REVERSED`.                  | M        |
| FR-PAY-08 | When admin marks a payout as paid, the earnings or commissions in it become `PAID`.                                   | M        |
| FR-PAY-09 | Minimum payout request is ₱500.                                                                                       | S        |

### 3.8 Administration (ADM)

| ID        | Requirement                                                                                        | Priority |
| --------- | -------------------------------------------------------------------------------------------------- | -------- |
| FR-ADM-01 | Admin can view merchant applications and approve, reject, or suspend merchants.                    | M        |
| FR-ADM-02 | Admin can view affiliate applications and approve, reject, or suspend affiliates.                  | M        |
| FR-ADM-03 | Admin can create, edit, and list categories.                                                       | M        |
| FR-ADM-04 | Admin can view all products and deactivate any product.                                            | M        |
| FR-ADM-05 | Admin can set the platform fee rate, default commission rate, and min/max commission rates.        | M        |
| FR-ADM-06 | Admin can view all orders and refund a paid order (full order only) within the return window.      | M        |
| FR-ADM-07 | Admin can approve earnings and commissions past the return window.                                 | M        |
| FR-ADM-08 | Admin can view merchant and affiliate payout requests and mark them as paid.                       | M        |
| FR-ADM-09 | Admin can mark a merchant order as delivered if the merchant does not.                             | S        |
| FR-ADM-10 | Admin dashboard shows total sales, platform fees, orders, merchants, affiliates, and amounts owed. | S        |

---

## 4. Business Rules

| ID    | Rule                                                                                                                                                                                                                                                      |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| BR-01 | **Single-tier affiliates only.** Commissions come only from sales made through an affiliate's own link. No downlines, levels, sign-up fees, or recruitment rewards.                                                                                       |
| BR-02 | **No self-referral.** No commission if the buyer is the referring affiliate.                                                                                                                                                                              |
| BR-03 | **No self-purchase.** A merchant cannot buy their own products.                                                                                                                                                                                           |
| BR-04 | **Last click wins.** The most recent valid referral within 30 days gets the credit.                                                                                                                                                                       |
| BR-05 | **Merchant pays the commission.** The affiliate commission and platform fee are deducted from the merchant's item total.                                                                                                                                  |
| BR-06 | **Payment confirmed by webhook only.** An order is never marked paid from the browser. The webhook signature must be verified.                                                                                                                            |
| BR-07 | **Server-side money.** All prices, totals, fees, earnings, and commissions are calculated on the server.                                                                                                                                                  |
| BR-08 | **Integer money.** All amounts are stored in centavos. Fees and commissions are rounded down to the nearest centavo; any remainder goes to the merchant.                                                                                                  |
| BR-09 | **Locked values.** Item prices, platform fee rate, and commission rate are saved at time of payment and do not change later.                                                                                                                              |
| BR-10 | **Only approved profiles act.** Referral codes of non-approved affiliates are ignored. Products of non-approved merchants are hidden.                                                                                                                     |
| BR-11 | **Full refunds only** in v1.0, and only until the return window ends (24 hours after delivery); no exception after that. The merchant carries a refund: their earning is reversed. Already `PAID` earnings or commissions are not reversed automatically. |
| BR-12 | **Default values.** Platform fee 5%; default commission 10%; commission range 5–30%; attribution window 30 days; return window 24 hours after delivery; minimum payout ₱500. Admin can change the rates.                                                  |

---

## 5. Non-Functional Requirements

### 5.1 Security (SEC)

| ID         | Requirement                                                                                                                                                                                      |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NFR-SEC-01 | Passwords are hashed (Better Auth); never stored in plain text.                                                                                                                                  |
| NFR-SEC-02 | Role and ownership checks happen on the server for every protected page and action (e.g. a merchant can only edit their own products).                                                           |
| NFR-SEC-03 | All user input is validated with Zod on the server.                                                                                                                                              |
| NFR-SEC-04 | Payment webhook signatures are verified; unverified webhook calls are rejected and logged.                                                                                                       |
| NFR-SEC-05 | Webhook handling is idempotent: the same event received twice does not create duplicate earnings.                                                                                                |
| NFR-SEC-06 | Secrets (database, auth, payment webhook secret) live in environment variables only; `.env*` is never committed.                                                                                 |
| NFR-SEC-07 | Referral click tracking is rate-limited per visitor; visitor IPs are stored only as a hash.                                                                                                      |
| NFR-SEC-08 | Users can only see their own orders, earnings, commissions, and payouts. GCash payout numbers and personal information (date of birth, marital status) are visible only to the owner and admins. |
| NFR-SEC-09 | Login is locked for 15 minutes after 3 failed attempts for one email, or 10 from one IP address. Emails and IPs are stored only as a hash.                                                       |
| NFR-SEC-10 | One IP address can create at most 5 accounts per hour. The IP is stored only as a hash.                                                                                                          |

### 5.2 Performance (PERF)

| ID          | Requirement                                                                 |
| ----------- | --------------------------------------------------------------------------- |
| NFR-PERF-01 | Lighthouse Performance 90+ on home, product list, and product detail pages. |
| NFR-PERF-02 | Images are optimized (Next.js Image, proper sizes, lazy loading).           |
| NFR-PERF-03 | Product list pages load in under 2 seconds on a normal connection.          |

### 5.3 Usability and Accessibility (UX)

| ID        | Requirement                                                              |
| --------- | ------------------------------------------------------------------------ |
| NFR-UX-01 | Fully responsive at 375px, 768px, and 1280px.                            |
| NFR-UX-02 | WCAG 2.1 AA: color contrast, keyboard navigation, form labels, alt text. |
| NFR-UX-03 | Every page has loading, empty, and error states.                         |
| NFR-UX-04 | Money is displayed in PHP format (₱1,299.00).                            |
| NFR-UX-05 | Lighthouse Accessibility, Best Practices, and SEO 90+.                   |

### 5.4 Reliability and Data (DATA)

| ID          | Requirement                                                                                         |
| ----------- | --------------------------------------------------------------------------------------------------- |
| NFR-DATA-01 | Payment confirmation (stock, order status, earnings, commissions) runs in one database transaction. |
| NFR-DATA-02 | Every webhook event is stored with its ID and result for auditing.                                  |
| NFR-DATA-03 | Database changes are made only through Prisma migrations.                                           |
| NFR-DATA-04 | A seed script creates categories, merchants, products, and demo accounts for every role.            |

### 5.5 Maintainability (MAINT)

| ID           | Requirement                                                                                       |
| ------------ | ------------------------------------------------------------------------------------------------- |
| NFR-MAINT-01 | TypeScript strict mode; no `any` without a comment explaining why.                                |
| NFR-MAINT-02 | Lint, typecheck, and tests must pass in CI before merging.                                        |
| NFR-MAINT-03 | Money-split and commission logic has unit tests for every business rule.                          |
| NFR-MAINT-04 | E2E tests cover: register → buy from two merchants → pay; and referral link → order → commission. |
| NFR-MAINT-05 | README explains features, tech stack, setup, and demo accounts.                                   |

---

## 6. External Interfaces

| System                     | Use                                                                             |
| -------------------------- | ------------------------------------------------------------------------------- |
| Simulated GCash (built in) | GCash payment page and signed payment events; PayMongo API can replace it later |
| Neon PostgreSQL            | Main database                                                                   |
| Vercel                     | Hosting, environment variables, preview deployments                             |

---

## 7. Main Pages

| Area           | Pages                                                                                                       |
| -------------- | ----------------------------------------------------------------------------------------------------------- |
| Store (public) | Home, Product list, Product detail, Merchant store page, Cart, Login, Register                              |
| Customer       | Checkout, Payment result, Order history, Order detail, Account, Become a merchant, Become an affiliate      |
| Merchant       | Dashboard, Products, Product form, Orders, Earnings and payouts, Store profile                              |
| Affiliate      | Dashboard, Referral links, Commissions, Payouts                                                             |
| Admin          | Dashboard, Merchants, Affiliates, Categories, Products, Orders, Earnings and commissions, Payouts, Settings |

---

## 8. Traceability

Each user story in `03-product-backlog.md` must reference at least one FR or NFR ID. Each FR with priority **M** must be covered by at least one user story.

---

## 9. Change Log

| Version | Date         | Change                                                                                                                                                                             | Reason                                                                                            |
| ------- | ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1.0     | Dec 8, 2026  | Initial SRS                                                                                                                                                                        | —                                                                                                 |
| 1.1     | Dec 8, 2026  | Added Merchant role (MER), money split (PAY), merchant orders, GCash via PayMongo with webhook, email-only registration with name suggestion, separate merchant/affiliate profiles | Charter v1.1                                                                                      |
| 1.2     | Dec 11, 2026 | Added NFR-SEC-09 login lock                                                                                                                                                        | Product Owner decision during US-02                                                               |
| 1.3     | Dec 12, 2026 | Added FR-AUTH-08 personal information and FR-AUTH-09 profile picture; NFR-SEC-08 covers personal information                                                                       | Product Owner decision after US-03                                                                |
| 1.4     | Dec 16, 2026 | FR-ORD-04/05, NFR-SEC-04/06 and external interfaces: simulated GCash instead of PayMongo test mode                                                                                 | Product Owner decision before US-15: an unactivated PayMongo account is deactivated after 30 days |
| 1.5     | Dec 22, 2026 | Return window 24 hours instead of 7 days (BR-12, glossary); refunds only within it (BR-11, FR-ADM-06)                                                                              | Product Owner decision: the merchant, not the platform, carries a refund                          |
| 1.6     | Dec 30, 2026 | Added NFR-SEC-10 sign-up limit                                                                                                                                                     | Product Owner decision during TS-09                                                               |
