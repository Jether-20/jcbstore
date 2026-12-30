/**
 * The demo activity of docs/seed-data.md section 6 (TS-13): who buys what, on which day, and how far
 * each order gets. Day 1 is 30 days before the day the seed first runs and day 30 is the day before
 * it; hours are Philippine time. scripts/demo-activity-lib.ts plays it through the real services.
 */

/** Demo accounts the activity needs (docs/seed-data.md section 3). No admin account is made. */
export const ACTIVITY_ACCOUNTS = {
  customer: { firstName: "Carla", lastName: "Reyes", email: "customer@jcbstore.test" },
  affiliate: { firstName: "Maria", lastName: "Cruz", email: "maria@jcbstore.test" },
  applicant: { firstName: "Juan", lastName: "Dela Cruz", email: "juan@jcbstore.test" },
} as const;

export const AFFILIATE_CODE = "MARIA01";

/** Fake numbers, all different from each other and from the merchants', so nothing looks like a self-referral. */
export const AFFILIATE_PROFILE = {
  gcashNumber: "09175550301",
  promotionNote: "I share my favorite local finds on my Facebook page and in short TikTok videos.",
};
export const APPLICANT_PROFILE = {
  gcashNumber: "09175550302",
  promotionNote: "I run a food and lifestyle blog in Cebu and want to feature JCBSTORE sellers every week.",
};
export const SHIPPING = {
  shippingName: "Carla Reyes",
  shippingAddress: "18 Mango Ave., Brgy. Kamputhaw, Cebu City, 6000",
  shippingPhone: "09175550300",
};

export type DemoOrder = {
  day: number;
  hour: number;
  /** Bought through MARIA01's link. */
  referred?: true;
  /** Product slug and quantity. */
  items: [slug: string, qty: number][];
  /** Days after the order. A step left out has not happened yet. */
  shipped?: number;
  delivered?: number;
  approved?: number;
  /** Approved before the payouts, so its amounts are in them (see PAYOUTS). */
  inPayout?: true;
};

const DONE = { shipped: 1, delivered: 3, approved: 5 };

export const ORDERS: DemoOrder[] = [
  {
    day: 1,
    hour: 10,
    referred: true,
    items: [
      ["woven-abaca-bag", 1],
      ["leather-sandals", 1],
    ],
    ...DONE,
    inPayout: true,
  },
  {
    day: 3,
    hour: 19,
    referred: true,
    items: [
      ["benguet-arabica-beans", 2],
      ["cold-brew-1l", 1],
    ],
    ...DONE,
    inPayout: true,
  },
  {
    day: 5,
    hour: 15,
    items: [
      ["ube-cheesecake", 1],
      ["butter-croissant", 4],
    ],
    ...DONE,
    inPayout: true,
  },
  {
    day: 7,
    hour: 9,
    items: [
      ["caramel-macchiato", 2],
      ["americano", 1],
      ["ceramic-mug-set", 1],
    ],
    ...DONE,
    inPayout: true,
  },
  {
    day: 11,
    hour: 20,
    referred: true,
    items: [
      ["abaca-table-runner", 1],
      ["scented-soy-candle", 2],
    ],
    ...DONE,
  },
  { day: 12, hour: 13, items: [["wireless-earbuds", 1]], ...DONE },
  {
    day: 14,
    hour: 11,
    items: [
      ["ensaymada", 1],
      ["cinnamon-roll", 3],
      ["matcha-latte", 2],
    ],
    ...DONE,
  },
  {
    day: 16,
    hour: 21,
    referred: true,
    items: [
      ["power-bank-10000mah", 1],
      ["usb-c-fast-charger", 1],
    ],
    ...DONE,
  },
  {
    day: 18,
    hour: 16,
    items: [
      ["canvas-tote-bag", 1],
      ["bucket-hat", 1],
    ],
    ...DONE,
  },
  {
    day: 20,
    hour: 8,
    items: [
      ["iced-spanish-latte", 2],
      ["chocolate-chip-cookies", 1],
    ],
    ...DONE,
  },
  {
    day: 22,
    hour: 18,
    referred: true,
    items: [
      ["linen-button-up-shirt", 1],
      ["terracotta-plant-pot", 2],
    ],
    ...DONE,
  },
  // Past the return window, waiting for the admin's approval.
  { day: 24, hour: 14, items: [["led-desk-lamp", 1]], shipped: 1, delivered: 3 },
  {
    day: 26,
    hour: 10,
    referred: true,
    items: [
      ["woven-placemats", 1],
      ["strawberry-milk", 2],
    ],
    shipped: 1,
    delivered: 3,
  },
  {
    day: 28,
    hour: 12,
    items: [
      ["beaded-bracelet", 2],
      ["leche-flan", 1],
    ],
    shipped: 1,
  },
  {
    day: 30,
    hour: 17,
    items: [
      ["iced-dark-chocolate", 2],
      ["banana-bread-loaf", 1],
      ["clear-phone-case", 1],
    ],
  },
];

/** One paid payout per role: requested on day 14 and paid on day 15, from the `inPayout` orders. */
export const PAYOUTS = {
  requested: { day: 14, hour: 9 },
  paid: { day: 15, hour: 9 },
  merchantSlug: "brew-haven-coffee",
  merchantReference: "DEMO-BREWHAVEN-0001",
  affiliateReference: "DEMO-MARIA01-0001",
};

export type DemoClick = { day: number; hour: number; minute: number; ip: string; path: string };

const CLICK_PATHS = ["/", "/products/woven-abaca-bag", "/products/leather-sandals", "/products/cold-brew-1l"];

/** 2 to 6 clicks a day, 120 in all, each from its own visitor (IPs reserved for documentation). */
export const CLICKS: DemoClick[] = Array.from({ length: 30 }, (_, d) => d + 1)
  .flatMap((day) => Array.from({ length: ((day * 7) % 5) + 2 }, (_, i) => ({ day, i })))
  .map(({ day, i }, n) => ({
    day,
    hour: 8 + i * 2,
    minute: (day * 7 + i * 17) % 60,
    ip: `203.0.113.${n + 1}`,
    path: CLICK_PATHS[n % CLICK_PATHS.length],
  }));
