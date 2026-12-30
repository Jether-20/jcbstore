# UI Design: jcbstore

|                      |                                                  |
| -------------------- | ------------------------------------------------ |
| **Version**          | 1.4                                              |
| **Date**             | December 9, 2026                                 |
| **Author**           | Jether Bagor                                     |
| **Design approach**  | Refactoring UI principles                        |
| **Visual direction** | Warm café: terracotta, cream, warm gray          |
| **Related**          | `02-srs.md` (v1.1), `04-system-design.md` (v1.1) |

This is the single source of truth for UI. The `ui-designer` subagent must follow it exactly and must not invent new colors, sizes, or styles.

---

## 1. Design Principles (Refactoring UI)

1. **Feature first, not layout.** Design one real piece (e.g. a product card) before the page shell.
2. **Grayscale first.** Get spacing and hierarchy right without color; add color last.
3. **Hierarchy through weight and color, not only size.** Primary text: dark and bold. Secondary: gray. Tertiary: lighter gray.
4. **Emphasize by de-emphasizing.** Make competing elements quieter instead of making the main one louder.
5. **Use systems, not random values.** Only use the spacing, type, color, radius, and shadow scales in this document.
6. **Start with too much whitespace,** then remove. Crowded is worse than airy.
7. **Fewer borders.** Separate with spacing, background color, or shadow first.
8. **Labels are a last resort.** `₱165.00` needs no "Price:" label. Use labels only when the value is unclear.
9. **Shades, not opacity.** Every color has a 50–900 scale. Never put gray text on a colored background; use a shade of that color.
10. **Shadows show elevation.** Small for cards, large for dialogs.
11. **Design the empty state.** Every list has a friendly empty state with a next action.
12. **Supercharge defaults.** Icons in buttons, accent on active nav, nice bullets — small touches that make plain elements feel finished.

---

## 2. Color

### 2.1 Primary — Terracotta

Used for: primary buttons, links, active navigation, price highlight, focus ring.

| 50        | 100       | 200       | 300       | 400       | 500       | **600**       | 700       | 800       | 900       |
| --------- | --------- | --------- | --------- | --------- | --------- | ------------- | --------- | --------- | --------- |
| `#FDF6F1` | `#FAE8DC` | `#F4CDB5` | `#EBA884` | `#DF7F52` | `#CC6236` | **`#B4532A`** | `#8F4122` | `#6B321C` | `#4A2414` |

- Buttons: `600` background, white text (contrast 5.0:1 ✓), hover `700`
- Light tint backgrounds: `50`–`100` with `700`–`800` text

### 2.2 Neutral — Warm Gray

Used for: text, backgrounds, borders, dividers.

| 50        | 100       | 200       | 300       | 400       | 500       | 600       | 700       | 800       | 900       |
| --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- | --------- |
| `#FAF8F5` | `#F3EFEA` | `#E6E0D8` | `#D2CAC0` | `#A89E92` | `#7D7469` | `#5E564D` | `#463F38` | `#2F2A25` | `#1C1916` |

| Use                              | Shade                         |
| -------------------------------- | ----------------------------- |
| Page background (store)          | `50`                          |
| Card / surface                   | white                         |
| Subtle section / table header    | `100`                         |
| Borders and dividers             | `200`                         |
| Placeholder text, disabled       | `400` (not for readable text) |
| Tertiary text (meta, timestamps) | `500` (4.6:1 on white ✓)      |
| Secondary text                   | `600`                         |
| Primary text, headings           | `900`                         |

### 2.3 Accent — Ube

Used sparingly: affiliate features, referral badges, "New" tags.

| 50        | 100       | 600       | 700       | 800       |
| --------- | --------- | --------- | --------- | --------- |
| `#F5F1FA` | `#E8DEF5` | `#6D4C9F` | `#573C80` | `#422D61` |

### 2.3b Brand — Emerald

The JCBSTORE wordmark, the "Become an affiliate" button and small affiliate labels. Contrast is checked by `tests/e2e/accessibility.spec.ts` (TS-10).

| Token         | Color     | Use                                                                  |
| ------------- | --------- | -------------------------------------------------------------------- |
| `brand`       | `#007F54` | Text on white (5.1:1 ✓); button background with light text (4.9:1 ✓) |
| `brand-light` | `#00BC7D` | Text on the dark primary color only (7.3:1 ✓); not readable on white |

### 2.4 Semantic

| Purpose | 50 (bg)   | 600 (icon/border) | 800 (text) |
| ------- | --------- | ----------------- | ---------- |
| Success | `#ECF8F0` | `#2F8A55`         | `#1E5C38`  |
| Warning | `#FEF6E6` | `#C98A0A`         | `#7A5306`  |
| Danger  | `#FDEEEE` | `#C93B3B`         | `#842626`  |
| Info    | `#EEF4FC` | `#3B73C9`         | `#264B84`  |

### 2.5 Status badges

| Status                                                       | Style                          |
| ------------------------------------------------------------ | ------------------------------ |
| `PENDING`, `AWAITING_PAYMENT`, `REQUESTED`                   | Warning                        |
| `PAID`, `APPROVED`, `DELIVERED`                              | Success                        |
| `TO_SHIP`, `SHIPPED`                                         | Info                           |
| `CANCELLED`, `REJECTED`, `SUSPENDED`, `REVERSED`, `REFUNDED` | Danger                         |
| Inactive product                                             | Neutral (`100` bg, `700` text) |

Badges: 50 background + 800 text, `text-xs font-medium`, pill radius, sentence case ("Paid", not "PAID").

---

## 3. Typography

**Fonts** (via `next/font/google`):

- **Inter** — all UI text, dashboards, forms, prices
- **Fraunces** — display headings on store pages only (hero, section titles, product name on detail page). Never in dashboards.

### Type scale

| Token       | Size / line height | Use                                             |
| ----------- | ------------------ | ----------------------------------------------- |
| `text-xs`   | 12 / 16            | Badges, captions, table meta                    |
| `text-sm`   | 14 / 20            | Secondary text, table cells, labels             |
| `text-base` | 16 / 24            | Body, inputs, buttons                           |
| `text-lg`   | 18 / 28            | Card titles, prices on cards                    |
| `text-xl`   | 20 / 28            | Section headings in dashboards                  |
| `text-2xl`  | 24 / 32            | Page titles in dashboards, price on detail page |
| `text-3xl`  | 30 / 36            | Store section titles (Fraunces)                 |
| `text-4xl`  | 36 / 40            | Product name on detail page (Fraunces)          |
| `text-5xl`  | 48 / 1             | Home hero only (Fraunces)                       |

**Weights:** 400 (body), 500 (labels, buttons, nav), 600 (headings, prices), 700 (hero only).
**Rules:** max line length ~65 characters for paragraphs; numbers in tables use `tabular-nums`; no ALL CAPS except tiny overlines with letter spacing.

---

## 4. Spacing, Radius, Shadow

**Spacing scale (px):** 4, 8, 12, 16, 24, 32, 48, 64, 96 (Tailwind `1, 2, 3, 4, 6, 8, 12, 16, 24`). No other values.

| Use                       | Value                     |
| ------------------------- | ------------------------- |
| Inside buttons and inputs | 12 × 16                   |
| Inside cards              | 16 (mobile), 24 (desktop) |
| Between related items     | 8–12                      |
| Between groups            | 24–32                     |
| Between page sections     | 48–96                     |

**Radius:** `rounded-md` 6px (inputs, buttons, badges-square), `rounded-xl` 12px (cards, images), `rounded-2xl` 16px (dialogs, hero), `rounded-full` (pills, avatars).

**Shadows:**

| Token       | Use                   |
| ----------- | --------------------- |
| `shadow-xs` | Inputs, small buttons |
| `shadow-sm` | Cards at rest         |
| `shadow-md` | Card hover, dropdowns |
| `shadow-xl` | Dialogs, sheets       |

Shadows are warm-tinted (based on neutral 900 at low opacity), never pure black.

---

## 5. Layout

**Breakpoints:** mobile 375, `sm` 640, `md` 768, `lg` 1024, `xl` 1280.
**Max content width:** 1280px, centered, side padding 16 (mobile) / 24 (tablet) / 32 (desktop).

### Store layout

- **Header:** logo left; cart icon with count and account menu right. Sticky, white, bottom border neutral 200.
- **Search bar:** not part of the header. It sits under the header on the page background, centered (up to `max-w-2xl`), on every page and screen size, with live suggestions under it, and scrolls away with the page.
- **Footer:** neutral 900 background, neutral 300 text; links: About, Become a merchant, Become an affiliate.
- **Product grid:** 2 columns (mobile), 3 (tablet), 4 (desktop); gap 16 / 24.

### Dashboard layout (merchant, affiliate, admin)

- **Sidebar** (desktop, 240px): white, nav items with icon + label; active item primary 50 background + primary 700 text.
- **Mobile:** sidebar becomes a sheet opened from a menu button.
- **Content:** neutral 50 background; page title `text-2xl font-semibold`; content in white cards.
- **Role switch:** users who are both merchant and affiliate see a switcher in the sidebar header.

---

## 6. Components

All built on shadcn/ui, restyled with these tokens.

### Buttons

| Variant   | Style                                          | Use                                                                |
| --------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| Primary   | primary 600 bg, white text                     | One main action per view                                           |
| Secondary | white bg, neutral 200 border, neutral 900 text | Other actions                                                      |
| Ghost     | no bg, neutral 600 text, neutral 100 hover     | Tertiary, table row actions                                        |
| Danger    | danger 600 bg, white text                      | Destructive (refund, reject, suspend) — always with confirm dialog |

Sizes: `sm` (32px), `md` (40px, default), `lg` (48px, checkout). Loading state shows a spinner and disables the button.

### Inputs

- 40px tall, neutral 200 border, `rounded-md`, white bg
- Focus: primary 600 ring (2px)
- Label above (`text-sm font-medium`), help text below (`text-sm` neutral 500), error below (`text-sm` danger 800) with danger 600 border
- Money inputs show a `₱` prefix
- Password fields (login, register) have an eye button inside the right edge (`PasswordInput`): 40px wide, `neutral-600` icon, "Show password" / "Hide password" for screen readers. Hidden by default and again on submit

### Product card

```
┌──────────────────────┐
│                      │
│     image 1:1        │  rounded-xl, object-cover
│                      │
├──────────────────────┤
│ Ube Cheesecake       │  text-base font-medium neutral 900, 2 lines max
│ Sweet Crumbs Bakery  │  text-sm neutral 500
│ ₱950.00              │  text-lg font-semibold neutral 900
│ [ Add to cart ]      │  secondary button, full width (or icon on mobile)
└──────────────────────┘
```

- White card, `shadow-sm`, hover `shadow-md` and image scale 1.03
- Out of stock: image at 60% opacity, "Out of stock" neutral badge, button disabled
- No border

### Price

- Always `₱1,299.00` format (`Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' })`)
- One helper `formatPeso(centavos)`; never format money inline

### Stat card (dashboards)

```
┌─────────────────────────┐
│ Pending earnings        │  text-sm neutral 500
│ ₱12,450.00              │  text-2xl font-semibold neutral 900
│ ↑ 3 new this week       │  text-xs success 800 (optional)
└─────────────────────────┘
```

### Tables (dashboards)

- Header row neutral 100 bg, `text-xs font-medium` neutral 600
- Rows separated by neutral 200 lines (no vertical borders)
- Money and numbers right-aligned, `tabular-nums`
- Row actions in a ghost "⋯" menu
- On mobile, tables become stacked cards

### Feedback

- **Toasts:** bottom-right (desktop), top (mobile); success / danger styles; auto-hide 4s
- **Confirm dialogs:** for every destructive or money action (refund, reject, suspend, mark payout paid)
- **Loading:** skeletons matching the final layout (not spinners) for lists and cards
- **Empty states:** simple icon (Lucide), one sentence, one action button

| Screen                | Empty message                                         | Action             |
| --------------------- | ----------------------------------------------------- | ------------------ |
| Cart                  | Your cart is empty.                                   | Browse products    |
| Customer orders       | No orders yet.                                        | Start shopping     |
| Merchant products     | Add your first product to start selling.              | Add product        |
| Merchant orders       | No orders yet. Share your store link!                 | Copy store link    |
| Affiliate commissions | No commissions yet. Share your link to start earning. | Copy referral link |
| Admin categories      | No categories yet.                                    | Add category       |

**Icons:** Lucide (comes with shadcn/ui), 16px in buttons, 20px in nav.

---

## 7. Imagery

- **Source:** Unsplash or Pexels (free for commercial and portfolio use). Pinterest only for inspiration.
- **Product images:** 1:1 square, min 800×800, consistent bright natural lighting, plain or soft backgrounds
- **Hero:** dark panel (`bg-primary`), text left and a grid of six 4:3 photo tiles right on desktop (3 × 2; 2 columns below `lg`, tiles under the text on mobile). Photos in `public/images/hero/` (`coffee`, `pastries`, `tech`, `bags`, `apparel`, `home`; 1200 × 900 WebP). Each tile is `rounded-xl`, shows a small uppercase label pill (black 60% background, white text) in the bottom-left corner, and links to its category.
- **Merchant banners:** not in v1.0; merchant identity uses the initials fallback below
- **Always** `next/image` with proper `sizes`; `alt` = product name
- **Merchant logos:** optional; fallback is store initials in a primary 100 circle with primary 800 text

---

## 8. Wireframes

### 8.1 Home

```
┌───────────────────────────────────────────────────────────┐
│ jcbstore                                       🛒 2   👤   │
├───────────────────────────────────────────────────────────┤
│           [ Search products...                  ]         │
│ ┌───────────────────────────────┬───────────────────────┐ │
│ │                               │                       │ │
│ │  Local finds, from café       │   hero image          │ │
│ │  treats to everyday           │   (portrait 2:3,      │ │
│ │  essentials. (Fraunces 5xl)   │    rounded-2xl)       │ │
│ │                               │                       │ │
│ │  Short supporting line in     │                       │ │
│ │  neutral 600.                 │                       │ │
│ │  [ Shop now ] [ Sell with us ]│                       │ │
│ └───────────────────────────────┴───────────────────────┘ │
│  Mobile: image on top (cropped 4:3), text below           │
│                                                           │
│  Shop by category                                         │
│  (Coffee) (Cakes) (Pastries) (Home) (Fashion) (Tech) ...  │
│                                                           │
│  Bestsellers                                  See all →   │
│  [card] [card] [card] [card]                              │
│                                                           │
│  Featured merchants                                       │
│  [ Brew Haven ] [ Sweet Crumbs ] [ Habi ] [ Lakad ] ...   │
│                                                           │
│  ┌──────────────────────┐ ┌─────────────────────────┐     │
│  │ Sell on jcbstore     │ │ Earn as an affiliate    │     │
│  │ [ Become a merchant ]│ │ [ Join the program ]    │     │
│  └──────────────────────┘ └─────────────────────────┘     │
├───────────────────────────────────────────────────────────┤
│ footer                                                    │
└───────────────────────────────────────────────────────────┘
```

### 8.2 Product list

```
┌───────────────────────────────────────────────────────────┐
│ header                                                    │
├───────────────────────────────────────────────────────────┤
│ Cakes & Desserts                      Sort: [Newest ▾]    │
│ 6 products                                                │
│                                                           │
│ Categories   │ [card] [card] [card]                       │
│ • All        │ [card] [card] [card]                       │
│ • Coffee     │                                            │
│ • Cakes  ◀   │        ‹ 1  2  3 ›                         │
│ ...          │                                            │
└───────────────────────────────────────────────────────────┘
Mobile: categories become horizontal scrolling pills above the grid.
```

### 8.3 Product detail

```
┌───────────────────────────────────────────────────────────┐
│ Home / Cakes & Desserts / Ube Cheesecake                  │
│ ┌─────────────────────┐   Ube Cheesecake (Fraunces 4xl)   │
│ │                     │   by Sweet Crumbs Bakery →        │
│ │    main image       │                                   │
│ │                     │   ₱950.00                         │
│ └─────────────────────┘   In stock (12)                   │
│ [thumb][thumb][thumb]                                     │
│                           Qty [ - 1 + ]                   │
│                           [     Add to cart      ]        │
│                                                           │
│                           Description text...             │
│                                                           │
│  ┌─ shown only to approved affiliates ─────────────────┐  │
│  │ Earn ₱95.00 per sale   [ Copy your link ]           │  │
│  └─────────────────────────────────────────────────────┘  │
└───────────────────────────────────────────────────────────┘
```

### 8.4 Cart

```
┌───────────────────────────────────────────────────────────┐
│ Your cart                                                 │
│ ┌──────────────────────────────────┐ ┌──────────────────┐ │
│ │ Brew Haven Coffee                │ │ Order summary    │ │
│ │ [img] Iced Spanish Latte  [-1+]  │ │ Subtotal ₱1,445  │ │
│ │       ₱165.00          Remove    │ │ Shipping  Free   │ │
│ │ Subtotal ₱165.00                 │ │ ──────────────   │ │
│ ├──────────────────────────────────┤ │ Total   ₱1,445   │ │
│ │ Sweet Crumbs Bakery              │ │ [  Checkout  ]   │ │
│ │ [img] Ube Cheesecake      [-1+]  │ └──────────────────┘ │
│ │       ₱950.00          Remove    │                      │
│ │ ...                              │                      │
│ └──────────────────────────────────┘                      │
└───────────────────────────────────────────────────────────┘
```

### 8.5 Checkout and payment result

```
Checkout                                Payment result
┌───────────────────────┬──────────┐    ┌──────────────────────────┐
│ Shipping details      │ Summary  │    │        (spinner)         │
│ Full name   [       ] │ 3 items  │    │ Confirming your GCash    │
│ Address     [       ] │ ₱1,445   │    │ payment...               │
│ Phone       [       ] │          │    │                          │
│                       │[Pay with │    │ → becomes:               │
│                       │  GCash]  │    │ ✓ Payment received!      │
│                       │          │    │ Order JCB-20261218-0001  │
└───────────────────────┴──────────┘    │ [ View order ]           │
                                        └──────────────────────────┘
```

### 8.6 Merchant dashboard

```
┌──────────────┬────────────────────────────────────────────┐
│ Brew Haven   │ Dashboard                                  │
│              │ ┌────────┐┌────────┐┌────────┐┌────────┐   │
│ ▣ Dashboard  │ │Sales   ││To ship ││Pending ││Approved│   │
│ ▢ Products   │ │₱8,420  ││ 3      ││₱5,100  ││₱2,300  │   │
│ ▢ Orders     │ └────────┘└────────┘└────────┘└────────┘   │
│ ▢ Payouts    │                                            │
│ ▢ Store      │ Orders to ship                 See all →   │
│              │ Order        Items   Total     Status      │
│              │ JCB-...0001  2       ₱330      To ship ⋯   │
│              │ JCB-...0002  1       ₱165      To ship ⋯   │
└──────────────┴────────────────────────────────────────────┘
```

### 8.7 Affiliate dashboard

```
┌──────────────┬────────────────────────────────────────────┐
│ Affiliate    │ Your referral link                         │
│              │ [ jcbstore.vercel.app/?ref=MARIA01 ] [Copy]│
│ ▣ Dashboard  │                                            │
│ ▢ Links      │ ┌────────┐┌────────┐┌────────┐┌────────┐   │
│ ▢ Commissions│ │Clicks  ││Orders  ││Conv.   ││Earned  │   │
│ ▢ Payouts    │ │ 248    ││ 12     ││ 4.8%   ││₱1,140  │   │
│              │ └────────┘└────────┘└────────┘└────────┘   │
│              │ Recent commissions                         │
│              │ Date     Product          Amount  Status   │
│              │ Dec 20   Ube Cheesecake   ₱95.00  Pending  │
└──────────────┴────────────────────────────────────────────┘
```

### 8.8 Admin — applications

```
┌──────────────┬────────────────────────────────────────────┐
│ Admin        │ Merchants                                  │
│              │ [Pending 2] [Approved] [Rejected] [Susp.]  │
│ ▢ Dashboard  │                                            │
│ ▣ Merchants  │ Store          Owner       Applied  Action │
│ ▢ Affiliates │ Kape Kalye     Ana Cruz    Dec 12   ⋯      │
│ ▢ Categories │ Bake My Day    Leo Santos  Dec 13   ⋯      │
│ ▢ Products   │                                            │
│ ▢ Orders     │ ⋯ → View details / Approve / Reject        │
│ ▢ Earnings   │     (Reject asks for a reason)             │
│ ▢ Payouts    │                                            │
│ ▢ Settings   │                                            │
└──────────────┴────────────────────────────────────────────┘
```

---

## 9. Accessibility

- WCAG 2.1 AA contrast; all color pairs in this document already meet it for their stated use
- Every page has one `h1`, also when its title is in a card (`<CardTitle><h1>…</h1></CardTitle>`)
- Every input has a visible label; errors are linked with `aria-describedby`
- Visible focus ring (primary 600) on every interactive element
- Full keyboard navigation; dialogs trap focus and close with Esc
- Status is never shown by color alone (badges always have text)
- Images have meaningful `alt`; decorative images use `alt=""`

---

## 10. Implementation Notes

- Tailwind v4: define the colors, fonts, radius, and shadows above as theme tokens in `globals.css` (`@theme`), and map shadcn/ui variables (`--primary`, `--background`, `--border`, `--ring`, etc.) to them
- Token names: `primary-50…900`, `neutral-50…900`, `ube-50…800`, `success/warning/danger/info-50/600/800`
- Do not use Tailwind's default color palette (e.g. `blue-500`) anywhere in the app
- Shared helpers: `formatPeso`, `StatusBadge`, `EmptyState`, `StatCard`, `PageHeader`

---

## 11. Change Log

| Version | Date         | Change                                                                                                                    | Reason                                                     |
| ------- | ------------ | ------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| 1.0     | Dec 9, 2026  | Initial UI design: Refactoring UI principles, warm café palette, components, wireframes                                   | Sprint 0                                                   |
| 1.1     | Dec 9, 2026  | Home hero changed to split layout with portrait image; hero copy updated for a general store (food + home, fashion, tech) | Final hero image is portrait; store is no longer food-only |
| 1.2     | Dec 13, 2026 | Added the admin categories empty state                                                                                    | US-05                                                      |
| 1.3     | Dec 17, 2026 | Search bar moved to its own row under the header on every screen size; the mobile search icon is removed                  | Product Owner request                                      |
| 1.4     | Dec 17, 2026 | Search bar moved out of the header: under it on the page background, scrolls with the page                                | Product Owner request                                      |
| 1.5     | Dec 17, 2026 | Home hero: six category photo tiles (`public/images/hero/`) instead of emoji tiles; each tile links to its category       | Product Owner request: show real products in the hero      |
| 1.6     | Dec 25, 2026 | Eye button on password fields to show or hide the password                                                                | Product Owner request                                      |
