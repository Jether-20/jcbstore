# Seed Data: jcbstore

|             |                                    |
| ----------- | ---------------------------------- |
| **Version** | 1.2                                |
| **Date**    | December 30, 2026                  |
| **Used by** | US-09 (Sprint 1), TS-13 (Sprint 5) |

---

## 1. Rules

- Users are created **through the Better Auth API** so passwords are hashed correctly. Never insert password hashes directly.
- All demo accounts use the password from the `SEED_DEMO_PASSWORD` environment variable. It is never hardcoded.
- All emails use the reserved `.test` domain.
- The seed is **idempotent**: it only creates what is missing (by email and slug), so running it twice creates no duplicates and never overwrites edits.
- The store seed creates only the merchant owner accounts below. The admin is a real account promoted with `npm run admin:promote`; the customer and affiliate accounts in section 3 are created by the demo activity (section 6).
- Other accounts are never changed. An existing `.test` account that `SEED_DEMO_PASSWORD` does not log in is skipped.
- Money in pesos below; store as centavos. Rates in percent below; store as basis points.
- Images: `public/images/products/<merchant-slug>/<product-slug>.webp`

---

## 2. Settings

| Setting            | Value    |
| ------------------ | -------- |
| Platform fee       | 5%       |
| Default commission | 10%      |
| Commission range   | 5% – 30% |
| Attribution window | 30 days  |
| Return window      | 24 hours |
| Minimum payout     | ₱500     |

---

## 3. Accounts

| Name               | Email                       | Base role | Profile                                                      |
| ------------------ | --------------------------- | --------- | ------------------------------------------------------------ |
| Admin Jcb          | Your own account            | ADMIN     | —                                                            |
| Carla Reyes        | `customer@jcbstore.test`    | CUSTOMER  | —                                                            |
| Brew Haven Owner   | `brewhaven@jcbstore.test`   | CUSTOMER  | Merchant: Brew Haven Coffee — **APPROVED**                   |
| Sweet Crumbs Owner | `sweetcrumbs@jcbstore.test` | CUSTOMER  | Merchant: Sweet Crumbs Bakery — **APPROVED**                 |
| Habi Owner         | `habi@jcbstore.test`        | CUSTOMER  | Merchant: Habi Home & Living — **APPROVED**                  |
| Lakad Owner        | `lakad@jcbstore.test`       | CUSTOMER  | Merchant: Lakad Lifestyle — **APPROVED**                     |
| Gadget Nook Owner  | `gadgetnook@jcbstore.test`  | CUSTOMER  | Merchant: Gadget Nook — **APPROVED**                         |
| Nena Santos        | `lolanena@jcbstore.test`    | CUSTOMER  | Merchant: Lola Nena's Kakanin — **PENDING** (for admin demo) |
| Maria Cruz         | `maria@jcbstore.test`       | CUSTOMER  | Affiliate: code `MARIA01` — **APPROVED**                     |
| Juan Dela Cruz     | `juan@jcbstore.test`        | CUSTOMER  | Affiliate — **PENDING** (for admin demo)                     |

GCash payout numbers: use fake numbers in the format `0917XXXXXXX`.

---

## 4. Categories

| Name                  | Slug                      |
| --------------------- | ------------------------- |
| Coffee                | `coffee`                  |
| Tea & Non-Coffee      | `tea-and-non-coffee`      |
| Cakes & Desserts      | `cakes-and-desserts`      |
| Pastries & Bread      | `pastries-and-bread`      |
| Home & Living         | `home-and-living`         |
| Fashion & Accessories | `fashion-and-accessories` |
| Tech Accessories      | `tech-accessories`        |

---

## 5. Merchants and Products

### Brew Haven Coffee — `brew-haven-coffee`

_Small-batch coffee and handcrafted drinks, brewed fresh every morning._

| Product                      | Slug                    | Category         | Price | Stock | Commission |
| ---------------------------- | ----------------------- | ---------------- | ----- | ----- | ---------- |
| Iced Spanish Latte           | `iced-spanish-latte`    | Coffee           | 165   | 50    | 10%        |
| Caramel Macchiato            | `caramel-macchiato`     | Coffee           | 175   | 50    | 10%        |
| Americano                    | `americano`             | Coffee           | 120   | 60    | 10%        |
| Cold Brew (1L)               | `cold-brew-1l`          | Coffee           | 380   | 20    | 12%        |
| Benguet Arabica Beans (250g) | `benguet-arabica-beans` | Coffee           | 450   | 25    | 12%        |
| Matcha Latte                 | `matcha-latte`          | Tea & Non-Coffee | 180   | 40    | 10%        |
| Iced Dark Chocolate          | `iced-dark-chocolate`   | Tea & Non-Coffee | 160   | 40    | 10%        |
| Strawberry Milk              | `strawberry-milk`       | Tea & Non-Coffee | 150   | 40    | 10%        |
| Calamansi Honey Tea          | `calamansi-honey-tea`   | Tea & Non-Coffee | 130   | 40    | 10%        |

### Sweet Crumbs Bakery — `sweet-crumbs-bakery`

_Home-style cakes, pastries, and Filipino bakery favorites baked daily._

| Product                      | Slug                     | Category         | Price | Stock | Commission |
| ---------------------------- | ------------------------ | ---------------- | ----- | ----- | ---------- |
| Ube Cheesecake               | `ube-cheesecake`         | Cakes & Desserts | 950   | 8     | 10%        |
| Chocolate Moist Cake (slice) | `chocolate-moist-cake`   | Cakes & Desserts | 140   | 30    | 10%        |
| Mango Graham Float           | `mango-graham-float`     | Cakes & Desserts | 320   | 15    | 10%        |
| Leche Flan                   | `leche-flan`             | Cakes & Desserts | 180   | 20    | 10%        |
| Tiramisu Cup                 | `tiramisu-cup`           | Cakes & Desserts | 160   | 25    | 10%        |
| Red Velvet Cupcakes (6)      | `red-velvet-cupcakes`    | Cakes & Desserts | 390   | 15    | 10%        |
| Butter Croissant             | `butter-croissant`       | Pastries & Bread | 95    | 40    | 10%        |
| Ensaymada (6)                | `ensaymada`              | Pastries & Bread | 360   | 20    | 10%        |
| Cinnamon Roll                | `cinnamon-roll`          | Pastries & Bread | 110   | 30    | 10%        |
| Banana Bread Loaf            | `banana-bread-loaf`      | Pastries & Bread | 280   | 15    | 10%        |
| Chocolate Chip Cookies (12)  | `chocolate-chip-cookies` | Pastries & Bread | 350   | 20    | 10%        |
| Pan de Sal (10)              | `pan-de-sal`             | Pastries & Bread | 60    | 0     | 10%        |

_Pan de Sal has stock 0 on purpose, to show the out-of-stock state._

### Habi Home & Living — `habi-home-and-living`

_Handwoven and handmade pieces for a warm, simple home._

| Product               | Slug                    | Category      | Price | Stock | Commission |
| --------------------- | ----------------------- | ------------- | ----- | ----- | ---------- |
| Rattan Storage Basket | `rattan-storage-basket` | Home & Living | 650   | 15    | 15%        |
| Terracotta Plant Pot  | `terracotta-plant-pot`  | Home & Living | 380   | 25    | 15%        |
| Ceramic Mug Set (2)   | `ceramic-mug-set`       | Home & Living | 520   | 20    | 15%        |
| Linen Throw Pillow    | `linen-throw-pillow`    | Home & Living | 590   | 15    | 15%        |
| Scented Soy Candle    | `scented-soy-candle`    | Home & Living | 350   | 30    | 15%        |
| Woven Placemats (4)   | `woven-placemats`       | Home & Living | 480   | 20    | 15%        |
| Wooden Serving Board  | `wooden-serving-board`  | Home & Living | 720   | 10    | 15%        |
| Abaca Table Runner    | `abaca-table-runner`    | Home & Living | 850   | 10    | 15%        |

### Lakad Lifestyle — `lakad-lifestyle`

_Everyday wear and accessories made for slow, easy days._

| Product               | Slug                    | Category              | Price | Stock | Commission |
| --------------------- | ----------------------- | --------------------- | ----- | ----- | ---------- |
| Canvas Tote Bag       | `canvas-tote-bag`       | Fashion & Accessories | 450   | 30    | 15%        |
| Woven Abaca Bag       | `woven-abaca-bag`       | Fashion & Accessories | 1,250 | 10    | 15%        |
| Leather Bifold Wallet | `leather-bifold-wallet` | Fashion & Accessories | 890   | 15    | 15%        |
| Straw Sun Hat         | `straw-sun-hat`         | Fashion & Accessories | 550   | 15    | 15%        |
| Linen Button-Up Shirt | `linen-button-up-shirt` | Fashion & Accessories | 1,100 | 12    | 15%        |
| Beaded Bracelet       | `beaded-bracelet`       | Fashion & Accessories | 250   | 40    | 15%        |
| Leather Sandals       | `leather-sandals`       | Fashion & Accessories | 1,450 | 10    | 15%        |
| Bucket Hat            | `bucket-hat`            | Fashion & Accessories | 390   | 25    | 15%        |

### Gadget Nook — `gadget-nook`

_Practical tech accessories for work, study, and play._

| Product              | Slug                  | Category         | Price | Stock | Commission |
| -------------------- | --------------------- | ---------------- | ----- | ----- | ---------- |
| Wireless Earbuds     | `wireless-earbuds`    | Tech Accessories | 1,890 | 20    | 5%         |
| Bluetooth Speaker    | `bluetooth-speaker`   | Tech Accessories | 1,650 | 15    | 5%         |
| Power Bank 10,000mAh | `power-bank-10000mah` | Tech Accessories | 990   | 25    | 5%         |
| USB-C Fast Charger   | `usb-c-fast-charger`  | Tech Accessories | 650   | 30    | 5%         |
| Laptop Sleeve 14"    | `laptop-sleeve-14`    | Tech Accessories | 780   | 15    | 5%         |
| LED Desk Lamp        | `led-desk-lamp`       | Tech Accessories | 1,200 | 12    | 5%         |
| Mechanical Keyboard  | `mechanical-keyboard` | Tech Accessories | 2,950 | 8     | 5%         |
| Clear Phone Case     | `clear-phone-case`    | Tech Accessories | 290   | 50    | 5%         |

### Lola Nena's Kakanin — `lola-nenas-kakanin`

_Traditional Filipino rice cakes made the old way._
**PENDING** application. No products. Used to demo merchant approval.

**Totals:** 6 merchants (5 approved, 1 pending), 7 categories, 45 products.

---

## 6. Demo Activity (TS-13, Sprint 5)

Added by its own command, `npm run demo:activity`, after the store seed (see the [runbook](runbooks/demo-accounts.md)). Created **through the real services** (referral clicks, checkout, signed payment event, fulfillment, approval, payouts), not by inserting rows, so all numbers follow the business rules. Only the three accounts and the two affiliate profiles are created directly.

- Accounts: Carla (the buyer), Maria (`MARIA01`, approved) and Juan (pending application). No admin account
- 15 paid orders from Carla, spread over the 30 days before the day of the first run, 6 of them referred by `MARIA01`
- One paid payout per role: Brew Haven Coffee and `MARIA01`, requested on day 14 and paid on day 15
- 120 referral clicks for `MARIA01`, 2 to 6 a day, each from its own visitor
- Safe to run again: every step has a fixed date counted from the first run, so a second run adds only what is missing. The dates do not move forward later
- Prices, rates and stock are the store's own at that moment. An order whose products are not on sale or short on stock is skipped and reported

Day 1 is 30 days before the first run and day 30 is the day before it. Orders ship 1 day after payment, are delivered 3 days after and approved 5 days after.

| Day | Referred | Items                                                                      | Reaches                  |
| --- | -------- | -------------------------------------------------------------------------- | ------------------------ |
| 1   | Yes      | `woven-abaca-bag` × 1, `leather-sandals` × 1                               | Approved, in the payouts |
| 3   | Yes      | `benguet-arabica-beans` × 2, `cold-brew-1l` × 1                            | Approved, in the payouts |
| 5   | No       | `ube-cheesecake` × 1, `butter-croissant` × 4                               | Approved, in the payouts |
| 7   | No       | `caramel-macchiato` × 2, `americano` × 1, `ceramic-mug-set` × 1            | Approved, in the payouts |
| 11  | Yes      | `abaca-table-runner` × 1, `scented-soy-candle` × 2                         | Approved                 |
| 12  | No       | `wireless-earbuds` × 1                                                     | Approved                 |
| 14  | No       | `ensaymada` × 1, `cinnamon-roll` × 3, `matcha-latte` × 2                   | Approved                 |
| 16  | Yes      | `power-bank-10000mah` × 1, `usb-c-fast-charger` × 1                        | Approved                 |
| 18  | No       | `canvas-tote-bag` × 1, `bucket-hat` × 1                                    | Approved                 |
| 20  | No       | `iced-spanish-latte` × 2, `chocolate-chip-cookies` × 1                     | Approved                 |
| 22  | Yes      | `linen-button-up-shirt` × 1, `terracotta-plant-pot` × 2                    | Approved                 |
| 24  | No       | `led-desk-lamp` × 1                                                        | Delivered                |
| 26  | Yes      | `woven-placemats` × 1, `strawberry-milk` × 2                               | Delivered                |
| 28  | No       | `beaded-bracelet` × 2, `leche-flan` × 1                                    | Shipped                  |
| 30  | No       | `iced-dark-chocolate` × 2, `banana-bread-loaf` × 1, `clear-phone-case` × 1 | To ship                  |
