import { randomUUID } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  backdateDelivered,
  backdateOrder,
  backdateShipped,
  returnUnappliedPayments,
  setFailedPaidEvent,
  createProduct,
  deactivateProduct,
  deactivateProducts,
  earningStatuses,
  disconnect,
  orderMoney,
  paymentState,
  productStock,
  setAffiliateCode,
  setAffiliateGcash,
  setAffiliateStatus,
  setMerchantStatus,
  setRole,
  unappliedPayments,
  webhookEvents,
} from "./helpers/db";
import { signPayload } from "../../src/server/payments/signature";

// US-16 Payment webhook confirms payment; US-17 order history and detail. Each run makes its own merchant and product, so the
// seeded stock is never used up. The secret is the one in .env.local (loaded by helpers/db).
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

let productId: string;
let merchantPage: Page;
let hiddenLaterId: string;
const PRODUCT = { name: `Zz ${RUN} Ensaymada`, slug: `${RUN}-ensaymada`, priceCentavos: 16_599, stock: 10 };
const HIDDEN_LATER = { name: `Zz ${RUN} Pandesal`, slug: `${RUN}-pandesal`, priceCentavos: 5_000, stock: 10 };

test.describe.configure({ timeout: 120_000, mode: "serial" });

async function register(browser: Browser, local: string): Promise<{ page: Page; email: string }> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const page = await context.newPage();
  const email = unique(local);
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  return { page, email };
}

test.beforeAll(async ({ browser }) => {
  const merchant = await register(browser, "pay.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Bread`, `${RUN}-bread`);
  productId = await createProduct(merchant.email, { ...PRODUCT, categoryId });
  hiddenLaterId = await createProduct(merchant.email, { ...HIDDEN_LATER, categoryId });
  // Kept logged in for the fulfillment test (US-27).
  merchantPage = merchant.page;
});

test.afterAll(async () => {
  await merchantPage?.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** Adds `qty` of the test product, checks out and stops on the simulated GCash page. */
async function checkoutToPaymentPage(
  page: Page,
  qty: number,
  slug = PRODUCT.slug,
): Promise<{ orderNumber: string; checkoutId: string }> {
  await page.goto(`/products/${slug}`);
  for (let i = 1; i < qty; i++) await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Juan Dela Cruz");
  await page.getByLabel("Address").fill("123 Rizal St., Brgy. Lahug, Cebu City");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("button", { name: "Pay with GCash" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_/);
  const checkoutId = page.url().split("/").pop()!;
  const orderNumber = (await page.getByText(/^Order JCB-/).textContent())!.replace("Order ", "").trim();
  return { orderNumber, checkoutId };
}

test("paying marks the order paid, reduces stock, locks values and empties the cart", async ({ browser }) => {
  const { page } = await register(browser, "pay.paid");
  const before = await productStock(productId);
  const { orderNumber } = await checkoutToPaymentPage(page, 2);

  await page.getByRole("button", { name: "Pay ₱331.98" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Cart/ })).toContainText("0");

  expect(await productStock(productId)).toBe(before - 2);
  const [row] = await paymentState(orderNumber);
  // 33,198 × 5% = 1,659.9 → 1,659; no referral → no commission.
  expect(row).toMatchObject({
    status: "PAID",
    paid: true,
    merchant_order_status: "TO_SHIP",
    platform_fee_bps: 500,
    commission_rate_bps: 1000,
    platform_fee_centavos: 1_659,
    commission_centavos: 0,
    merchant_earning_centavos: 31_539,
  });
  // US-24: one PENDING merchant earning, no commission.
  expect(await orderMoney(orderNumber)).toEqual({ affiliate_code: null, earnings: [31_539], commissions: [] });

  // US-17: the order is in the history and its detail shows the store and its status.
  await page.getByRole("link", { name: "View order" }).click();
  await expect(page).toHaveURL(`/account/orders/${orderNumber}`);
  await expect(page.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();
  const store = page.getByRole("region", { name: /^E2E Store/ });
  await expect(store.getByText("To ship")).toBeVisible();
  await expect(store.getByText(PRODUCT.name)).toBeVisible();
  await expect(store.getByText("₱165.99 × 2")).toBeVisible();
  await expect(page.getByText("0917 123 4567")).toBeVisible();

  await page.goto("/account/orders");
  const listRow = page.getByRole("row", { name: new RegExp(orderNumber) });
  await expect(listRow.getByText("Paid")).toBeVisible();
  await expect(listRow.getByText("₱331.98")).toBeVisible();

  // Another customer cannot open it.
  const other = await register(browser, "pay.other");
  await other.page.goto(`/account/orders/${orderNumber}`);
  await expect(other.page.getByText("This page could not be found.")).toBeVisible();
  await expect(other.page.getByText(PRODUCT.name)).toHaveCount(0);
});

test("a new customer has no orders yet", async ({ browser }) => {
  const { page } = await register(browser, "orders.empty");
  await page.goto("/account/orders");
  await expect(page.getByText("No orders yet.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Start shopping" })).toBeVisible();
});

test("cancelling marks the order cancelled and keeps the stock and cart", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.cancel");
  const before = await productStock(productId);
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1);

  await page.getByRole("button", { name: "Cancel payment" }).click();
  await expect(page.getByRole("heading", { name: "Payment not completed" })).toBeVisible();
  expect(await productStock(productId)).toBe(before);
  await expect(page.getByRole("link", { name: /^Cart/ })).toContainText("1");
  expect(await paymentState(orderNumber)).toEqual([
    expect.objectContaining({ status: "CANCELLED", cancelled: true, merchant_order_status: "CANCELLED" }),
  ]);

  // US-41 (security review M1): a payment arriving after the cancel is not applied but recorded to return.
  expect(await postPaid(request, checkoutId, PRODUCT.priceCentavos)).toEqual({ status: 200, result: "ignored" });
  expect(await unappliedPayments(orderNumber)).toEqual([
    { reason: "ORDER_CLOSED", amount_centavos: PRODUCT.priceCentavos, refunded: false },
  ]);
  expect((await paymentState(orderNumber))[0].status).toBe("CANCELLED");
  expect(await productStock(productId)).toBe(before);
});

test("the webhook refuses bad signatures and handles the same event only once", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.webhook");
  const before = await productStock(productId);
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1);

  const now = new Date();
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: "payment.paid",
    data: { checkoutId, amountCentavos: PRODUCT.priceCentavos, currency: "PHP" },
    createdAt: now.toISOString(),
  });
  const post = (signature: string) =>
    request.post("/api/webhooks/payment", {
      data: body,
      headers: { "content-type": "application/json", "x-payment-signature": signature },
    });

  // Forged: signed with another secret. Nothing changes.
  const forged = await post(signPayload(body, "f".repeat(64), now));
  expect(forged.status()).toBe(401);
  expect((await paymentState(orderNumber))[0].status).toBe("PENDING");

  const secret = process.env.PAYMENT_WEBHOOK_SECRET!;
  const first = await post(signPayload(body, secret, now));
  expect(first.status()).toBe(200);
  expect(await first.json()).toEqual({ result: "processed" });

  const again = await post(signPayload(body, secret, now));
  expect(await again.json()).toEqual({ result: "duplicate" });

  expect(await productStock(productId)).toBe(before - 1);
  expect((await paymentState(orderNumber))[0].status).toBe("PAID");
  expect(await webhookEvents(checkoutId)).toEqual([expect.objectContaining({ status: "PROCESSED" })]);
  // US-24: the repeated event adds no second earning.
  expect((await orderMoney(orderNumber)).earnings).toHaveLength(1);
});

test("the same event delivered twice at the same moment is processed once", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.race");
  const before = await productStock(productId);
  const { checkoutId } = await checkoutToPaymentPage(page, 1);

  const now = new Date();
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: "payment.paid",
    data: { checkoutId, amountCentavos: PRODUCT.priceCentavos, currency: "PHP" },
    createdAt: now.toISOString(),
  });
  const headers = {
    "content-type": "application/json",
    "x-payment-signature": signPayload(body, process.env.PAYMENT_WEBHOOK_SECRET!, now),
  };
  const responses = await Promise.all([
    request.post("/api/webhooks/payment", { data: body, headers }),
    request.post("/api/webhooks/payment", { data: body, headers }),
  ]);
  const results = await Promise.all(responses.map(async (r) => (await r.json()).result));
  expect(results.sort()).toEqual(["duplicate", "processed"]);
  expect(await productStock(productId)).toBe(before - 1);
});

test("the same event that cannot apply, delivered twice at once, is recorded once", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.racefail");
  const before = await productStock(productId);
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1);

  // Wrong amount. US-41 post-merge review M1, L2: whichever delivery wins, one row and no 200 before it is saved.
  const now = new Date();
  const amountCentavos = PRODUCT.priceCentavos - 1;
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: "payment.paid",
    data: { checkoutId, amountCentavos, currency: "PHP" },
    createdAt: now.toISOString(),
  });
  const headers = {
    "content-type": "application/json",
    "x-payment-signature": signPayload(body, process.env.PAYMENT_WEBHOOK_SECRET!, now),
  };
  const post = () => request.post("/api/webhooks/payment", { data: body, headers });
  await Promise.all([post(), post()]);
  expect((await post()).status()).toBe(200);
  expect(await unappliedPayments(orderNumber)).toEqual([
    { reason: "WRONG_AMOUNT", amount_centavos: amountCentavos, refunded: false },
  ]);
  expect((await paymentState(orderNumber))[0].status).toBe("CANCELLED");
  expect(await productStock(productId)).toBe(before);
});

test("an unpaid order is cancelled after 24 hours, not before (TS-12b)", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.expire");
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1);
  // What Vercel sends on schedule. There the job is private; `next dev` serves it like any route.
  const runJob = async () => {
    const response = await request.post("/api/jobs/expire-orders", {
      headers: {
        "ce-specversion": "1.0",
        "ce-type": "com.vercel.schedule.v1beta",
        "ce-source": "e2e",
        "ce-id": randomUUID(),
        "ce-vssscheduledat": new Date().toISOString(),
        "ce-vssscheduleid": "e2e",
        "ce-vssschedulename": "expire-orders",
        "ce-vssnamespace": "default",
        "ce-vssschedulesource": "static",
        "ce-vssexpression": "0 * * * *",
      },
    });
    expect(response.status()).toBe(200);
  };

  await backdateOrder(orderNumber, 23);
  await runJob();
  expect((await paymentState(orderNumber))[0].status).toBe("PENDING");

  // A paid event that failed: the money arrived, so the order waits for the next try (review L4).
  await backdateOrder(orderNumber, 25);
  await setFailedPaidEvent(checkoutId, true);
  await runJob();
  expect((await paymentState(orderNumber))[0].status).toBe("PENDING");
  await setFailedPaidEvent(checkoutId, false);

  await runJob();
  expect((await paymentState(orderNumber))[0].status).toBe("CANCELLED");
  await page.reload();
  await expect(page.getByText("This payment is closed.")).toBeVisible();

  // Money that still arrives is not lost: it is recorded to be returned (US-41).
  expect(await postPaid(request, checkoutId, PRODUCT.priceCentavos)).toEqual({ status: 200, result: "ignored" });
  expect(await unappliedPayments(orderNumber)).toEqual([
    { reason: "ORDER_CLOSED", amount_centavos: PRODUCT.priceCentavos, refunded: false },
  ]);

  // Another admin records the return while this admin's page is open: the dialog stays and says so.
  const admin = await register(browser, "admin.expire");
  await setRole(admin.email, "ADMIN");
  try {
    await admin.page.goto(`/admin/orders/${orderNumber}`);
    await expect(admin.page.getByRole("button", { name: "Record refund of ₱165.99" })).toBeVisible();
    await returnUnappliedPayments(orderNumber, `EX-${RUN}`.toUpperCase());
    await admin.page.getByRole("button", { name: "Record refund of ₱165.99" }).click();
    await expect(admin.page.getByText(/^Returned .+ · GCash reference EX-/)).toBeVisible();
    await expect(
      admin.page
        .getByRole("dialog")
        .getByText("This payment was already returned by another admin. Do not send money."),
    ).toBeVisible();
  } finally {
    await setRole(admin.email, "CUSTOMER");
    await admin.page.context().close();
  }
});

test("the webhook slows down an IP that keeps sending bad requests (TS-12b)", async ({ request }) => {
  const post = (ip: string) =>
    request.post("/api/webhooks/payment", { data: "{}", headers: { "x-forwarded-for": ip } }).then((r) => r.status());
  const bad = `203.0.113.${Math.floor(Math.random() * 256)}`;
  const statuses = await Promise.all(Array.from({ length: 20 }, () => post(bad)));
  expect(new Set(statuses)).toEqual(new Set([401]));
  expect(await post(bad)).toBe(429);
  expect(await post("198.18.0.1")).toBe(401);
});

test("a paid event for an unknown checkout is stored as failed and shown to the admin", async ({
  browser,
  request,
}) => {
  const checkoutId = `sim_${randomUUID()}`;
  expect(await postPaid(request, checkoutId, 5_000)).toEqual({ status: 500, result: "failed" });
  expect(await webhookEvents(checkoutId)).toEqual([expect.objectContaining({ status: "FAILED" })]);

  const admin = await register(browser, "admin.failed");
  await setRole(admin.email, "ADMIN");
  try {
    await admin.page.goto("/admin");
    await admin.page.getByRole("link", { name: "Check them" }).click();
    // The list shows the oldest 50; a shared dev database may hold more from earlier runs.
    const failed = admin.page.locator("#failed-payments");
    await expect(failed.getByRole("heading", { name: /^Payments to check \(\d+\)$/ })).toBeVisible();
    if ((await failed.getByRole("listitem").count()) < 50) {
      const row = failed.getByRole("listitem").filter({ hasText: checkoutId });
      await expect(row).toContainText("₱50.00");
      await expect(row).toContainText("No order has this checkout id");
    }
  } finally {
    await setRole(admin.email, "CUSTOMER");
    await admin.page.context().close();
  }
});

/** A signed paid event for this checkout, posted to the webhook route. */
async function postPaid(
  request: import("@playwright/test").APIRequestContext,
  checkoutId: string,
  amountCentavos: number,
) {
  const now = new Date();
  const body = JSON.stringify({
    id: `evt_${randomUUID()}`,
    type: "payment.paid",
    data: { checkoutId, amountCentavos, currency: "PHP" },
    createdAt: now.toISOString(),
  });
  const response = await request.post("/api/webhooks/payment", {
    data: body,
    headers: {
      "content-type": "application/json",
      "x-payment-signature": signPayload(body, process.env.PAYMENT_WEBHOOK_SECRET!, now),
    },
  });
  return { status: response.status(), result: (await response.json()).result };
}

test("a payment for the wrong amount does not mark the order paid", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.amount");
  const before = await productStock(productId);
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1);

  expect(await postPaid(request, checkoutId, PRODUCT.priceCentavos - 1)).toEqual({ status: 200, result: "failed" });
  // US-41: recorded to be returned, and the order is cancelled so it cannot be paid again.
  expect((await paymentState(orderNumber))[0].status).toBe("CANCELLED");
  expect(await unappliedPayments(orderNumber)).toEqual([
    { reason: "WRONG_AMOUNT", amount_centavos: PRODUCT.priceCentavos - 1, refunded: false },
  ]);
  expect(await productStock(productId)).toBe(before);
  expect(await webhookEvents(checkoutId)).toEqual([expect.objectContaining({ status: "FAILED" })]);
});

test("a product taken off sale before payment is not sold", async ({ browser, request }) => {
  const { page } = await register(browser, "pay.hidden");
  const { orderNumber, checkoutId } = await checkoutToPaymentPage(page, 1, HIDDEN_LATER.slug);
  await deactivateProduct(hiddenLaterId);

  expect(await postPaid(request, checkoutId, HIDDEN_LATER.priceCentavos)).toEqual({ status: 200, result: "failed" });
  expect((await paymentState(orderNumber))[0].status).toBe("CANCELLED");
  expect(await productStock(hiddenLaterId)).toBe(HIDDEN_LATER.stock);
  // One row for the event.
  expect(await unappliedPayments(orderNumber)).toHaveLength(1);

  // US-41 (FR-ORD-11): the money is recorded to be returned and the order cancelled. The buyer is told
  // and cannot pay it again (security review H1).
  await page.goto(`/checkout/pay/${checkoutId}`);
  await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
  await page.goto(`/checkout/result?order=${orderNumber}`);
  await expect(page.getByRole("heading", { name: "Order could not be completed" })).toBeVisible();
  await expect(
    page.getByText(
      /an item is no longer available\. Nothing was sold for it\. An admin will return ₱50\.00 to your GCash/,
    ),
  ).toBeVisible();
  await page.goto(`/account/orders/${orderNumber}`);
  await expect(page.getByText("Refund in progress")).toBeVisible();

  const admin = await register(browser, "admin.flagged");
  await setRole(admin.email, "ADMIN");
  try {
    await admin.page.goto("/admin");
    await expect(
      admin.page.getByText(/a refund: the money arrived but could not be applied to its order/),
    ).toBeVisible();
    await admin.page.goto("/admin/orders");
    await admin.page.locator("#needs-refund").getByRole("link", { name: orderNumber }).click();
    await expect(admin.page.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();
    await expect(admin.page.getByText("Needs refund", { exact: true })).toBeVisible();
    await expect(admin.page.getByText(`"${HIDDEN_LATER.name}" is no longer available`, { exact: true })).toBeVisible();

    // The dialog checks first, then the admin enters the GCash reference of the money returned.
    await admin.page.getByRole("button", { name: "Record refund of ₱50.00" }).click();
    const dialog = admin.page.getByRole("dialog");
    await expect(
      dialog.getByText(
        "Ready to record: this ₱50.00 payment was simulated. Do not send GCash; enter a test reference.",
      ),
    ).toBeVisible();
    const reference = `RN-${RUN}`.toUpperCase();
    await dialog.getByLabel("GCash reference number").fill(reference);
    await dialog.getByRole("button", { name: "Record refund" }).click();
    await expect(
      admin.page.getByText(`Refund of ₱50.00 for order ${orderNumber} recorded with GCash reference ${reference}.`),
    ).toBeVisible();
    await admin.page.reload();
    await expect(admin.page.getByText(new RegExp(`^Returned .+ by .+ · GCash reference ${reference}$`))).toBeVisible();
    await expect(admin.page.getByRole("button", { name: /^Record refund/ })).toHaveCount(0);
    expect(await unappliedPayments(orderNumber)).toEqual([
      { reason: "NOT_ON_SALE", amount_centavos: HIDDEN_LATER.priceCentavos, refunded: true },
    ]);
  } finally {
    await setRole(admin.email, "CUSTOMER");
    await admin.page.context().close();
  }

  await page.goto(`/checkout/result?order=${orderNumber}`);
  await expect(page.getByText(/It was returned to your GCash on /)).toBeVisible();
});

test("the webhook refuses a body that is too big", async ({ request }) => {
  const response = await request.post("/api/webhooks/payment", {
    data: "x".repeat(70 * 1024),
    headers: { "content-type": "application/json", "x-payment-signature": "t=1,v1=00" },
  });
  expect(response.status()).toBe(413);
});

// ---------------------------------------------------------------- referrals (US-23, US-24)

/** A new approved affiliate with a fresh code, e.g. ZZ483920. */
async function approvedAffiliate(
  browser: Browser,
  local: string,
): Promise<{ page: Page; email: string; code: string }> {
  const affiliate = await register(browser, local);
  const code = `ZZ${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
  await setAffiliateStatus(affiliate.email, "APPROVED");
  await setAffiliateCode(affiliate.email, code);
  return { ...affiliate, code };
}

/** Opens the product through a referral link; the tracker sends it and drops ?ref from the address bar. */
async function followLink(page: Page, code: string) {
  await page.goto(`/products/${PRODUCT.slug}?ref=${code.toLowerCase()}`);
  await expect(page).toHaveURL(`/products/${PRODUCT.slug}`);
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "jcb_ref")?.value ?? "")
    .toMatch(new RegExp(`^${code}\\.`));
}

test("a referred order earns the affiliate a pending commission", async ({ browser }) => {
  const maria = await approvedAffiliate(browser, "ref.affiliate");
  const { page } = await register(browser, "ref.buyer");
  await followLink(page, maria.code);
  const { orderNumber } = await checkoutToPaymentPage(page, 1);
  await page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();

  // 16,599: fee 5% = 829.95 → 829; commission 10% = 1,659.9 → 1,659; merchant 14,111.
  expect((await paymentState(orderNumber))[0]).toMatchObject({
    platform_fee_centavos: 829,
    commission_centavos: 1_659,
    merchant_earning_centavos: 14_111,
  });
  expect(await orderMoney(orderNumber)).toEqual({
    affiliate_code: maria.code,
    earnings: [14_111],
    commissions: [1_659],
  });
  // US-25: Maria's dashboard shows the click, the order and the commission.
  await maria.page.goto("/affiliate/dashboard");
  const stat = (label: string) =>
    maria.page.locator("[data-slot=card]").filter({ has: maria.page.getByText(label, { exact: true }) });
  await expect(stat("Clicks")).toContainText("1");
  await expect(stat("Referred orders")).toContainText("1");
  await expect(stat("Conversion rate")).toContainText("100%");
  await expect(stat("Pending")).toContainText("₱16.59");
  const row = maria.page.getByRole("row", { name: new RegExp(PRODUCT.name) });
  await expect(row).toContainText("₱16.59");
  await expect(row).toContainText("Pending");

  // Another affiliate sees none of it.
  const other = await approvedAffiliate(browser, "ref.other");
  await other.page.goto("/affiliate/dashboard");
  await expect(other.page.getByText("No commissions yet. Share your link to start earning.")).toBeVisible();
  await expect(other.page.getByText(PRODUCT.name)).toHaveCount(0);
});

test("an affiliate buying through their own link earns nothing", async ({ browser }) => {
  const maria = await approvedAffiliate(browser, "ref.self");
  await followLink(maria.page, maria.code);
  const { orderNumber } = await checkoutToPaymentPage(maria.page, 1);
  await maria.page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(maria.page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  expect(await orderMoney(orderNumber)).toEqual({ affiliate_code: null, earnings: [15_770], commissions: [] });
});

test("an affiliate suspended before payment earns nothing", async ({ browser }) => {
  const maria = await approvedAffiliate(browser, "ref.suspended");
  const { page } = await register(browser, "ref.buyer2");
  await followLink(page, maria.code);
  const { orderNumber } = await checkoutToPaymentPage(page, 1);
  expect((await orderMoney(orderNumber)).affiliate_code).toBe(maria.code);

  await setAffiliateStatus(maria.email, "SUSPENDED");
  await page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  expect(await orderMoney(orderNumber)).toEqual({ affiliate_code: null, earnings: [15_770], commissions: [] });
});

// ---------------------------------------------------------------- fulfillment (US-27)

test("the merchant ships and delivers a paid order; other stores cannot open it", async ({ browser }) => {
  const { page } = await register(browser, "ship.buyer");
  const { orderNumber } = await checkoutToPaymentPage(page, 1);
  await page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();

  await merchantPage.goto("/merchant/orders");
  await expect(merchantPage.getByRole("link", { name: "Orders", exact: true })).toHaveAttribute("aria-current", "page");
  await merchantPage
    .getByRole("link", { name: `View order ${orderNumber}` })
    .first()
    .click();
  await expect(merchantPage.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();
  await expect(merchantPage.getByText("123 Rizal St., Brgy. Lahug, Cebu City")).toBeVisible();
  await expect(merchantPage.getByText("0917 123 4567")).toBeVisible();
  const detailUrl = merchantPage.url();

  await merchantPage.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(merchantPage.getByText("Marked as shipped.")).toBeVisible();
  await expect(merchantPage.getByText(/^Shipped /)).toBeVisible();

  // Delivered opens 24 hours after shipping.
  await expect(merchantPage.getByRole("button", { name: "Mark as delivered" })).toBeDisabled();
  await expect(merchantPage.getByText(/^Available from /)).toBeVisible();
  await backdateShipped(orderNumber, 25);
  await merchantPage.reload();
  await merchantPage.getByRole("button", { name: "Mark as delivered" }).click();
  await merchantPage.getByRole("dialog").getByRole("button", { name: "Mark as delivered" }).click();
  await expect(merchantPage.getByText(/Marked as delivered/)).toBeVisible();
  await expect(merchantPage.getByText(/^Delivered /)).toBeVisible();
  await expect(merchantPage.getByRole("button", { name: /Mark as/ })).toHaveCount(0);

  // The customer sees it delivered.
  await page.goto(`/account/orders/${orderNumber}`);
  await expect(page.getByRole("region", { name: /^E2E Store/ }).getByText("Delivered")).toBeVisible();

  // Another approved merchant gets "not found".
  const other = await register(browser, "ship.other");
  await setMerchantStatus(other.email, "APPROVED");
  await other.page.goto(new URL(detailUrl).pathname);
  await expect(other.page.getByText("This page could not be found.")).toBeVisible();
  await expect(other.page.getByText("123 Rizal St., Brgy. Lahug, Cebu City")).toHaveCount(0);
});

test("an admin marks a shipped merchant order delivered (US-39)", async ({ browser }) => {
  const { page } = await register(browser, "admin.buyer");
  const { orderNumber } = await checkoutToPaymentPage(page, 1);
  await page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();

  await merchantPage.goto("/merchant/orders");
  await merchantPage
    .getByRole("link", { name: `View order ${orderNumber}` })
    .first()
    .click();
  await merchantPage.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(merchantPage.getByText("Marked as shipped.")).toBeVisible();

  const admin = await register(browser, "admin.orders");
  await setRole(admin.email, "ADMIN");
  try {
    await admin.page.goto("/admin/orders");
    await admin.page
      .getByRole("link", { name: `View order ${orderNumber}` })
      .first()
      .click();
    await expect(admin.page.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();
    // The split locked at payment: ₱165.99, fee 5% → ₱8.29, no referral, merchant ₱157.70.
    await expect(admin.page.getByRole("cell", { name: "₱8.29" })).toBeVisible();
    await expect(admin.page.getByRole("cell", { name: "₱157.70" })).toBeVisible();
    // The merchant earning line added by US-32 shows the same amount, still pending.
    await expect(admin.page.getByText("Merchant earning ₱157.70")).toBeVisible();

    await admin.page.getByRole("button", { name: "Mark as delivered" }).click();
    await admin.page.getByRole("dialog").getByRole("button", { name: "Mark as delivered" }).click();
    await expect(admin.page.getByText(/Marked as delivered/)).toBeVisible();
    await expect(admin.page.getByText(/Delivered /)).toBeVisible();
    await expect(admin.page.getByRole("button", { name: "Mark as delivered" })).toHaveCount(0);
  } finally {
    await setRole(admin.email, "CUSTOMER");
  }

  // A customer cannot open the admin page.
  await page.goto(`/admin/orders/${orderNumber}`);
  await expect(page).not.toHaveURL(/\/admin\/orders/);
});

test("an admin approves earnings and commissions after the return window (US-29)", async ({ browser }) => {
  const maria = await approvedAffiliate(browser, "approve.affiliate");
  const { page } = await register(browser, "approve.buyer");
  await followLink(page, maria.code);
  const { orderNumber } = await checkoutToPaymentPage(page, 1);
  await page.getByRole("button", { name: "Pay ₱165.99" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();

  await merchantPage.goto("/merchant/orders");
  await merchantPage
    .getByRole("link", { name: `View order ${orderNumber}` })
    .first()
    .click();
  await merchantPage.getByRole("button", { name: "Mark as shipped" }).click();
  await expect(merchantPage.getByText("Marked as shipped.")).toBeVisible();
  await backdateShipped(orderNumber, 25);
  await merchantPage.reload();
  await merchantPage.getByRole("button", { name: "Mark as delivered" }).click();
  await merchantPage.getByRole("dialog").getByRole("button", { name: "Mark as delivered" }).click();
  await expect(merchantPage.getByText(/Marked as delivered/)).toBeVisible();

  const admin = await register(browser, "approve.admin");
  await setRole(admin.email, "ADMIN");
  try {
    const orderLinks = admin.page.getByRole("link", { name: orderNumber, exact: true });
    // Still inside the 24-hour return window: not listed.
    await admin.page.goto("/admin/earnings");
    await expect(admin.page.getByRole("link", { name: "Earnings", exact: true })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(admin.page.getByRole("heading", { name: "Earnings" })).toBeVisible();
    await expect(orderLinks).toHaveCount(0);

    // Delivered 8 days ago, 12 hours after shipping: listed and flagged.
    await backdateDelivered(orderNumber, 8, 12);
    await admin.page.reload();
    const table = admin.page.locator("table");
    await expect(table.getByRole("link", { name: orderNumber, exact: true })).toHaveCount(2);
    const commissionRow = table.getByRole("row").filter({ hasText: maria.code });
    await expect(commissionRow).toContainText("₱16.59");
    await expect(commissionRow).toContainText("Fast delivery");
    await expect(commissionRow).not.toContainText("Possible self-referral");

    // TS-12b: the buyer's phone is the affiliate's GCash number, so the commission alone is flagged
    // and stays out of "Approve all", even when the delivery was not fast.
    await setAffiliateGcash(maria.email, "09171234567");
    await backdateDelivered(orderNumber, 8, 72);
    await admin.page.reload();
    await expect(commissionRow).toContainText("Possible self-referral");
    await expect(commissionRow).toContainText("Buyer and affiliate: same phone number");
    await expect(table.getByText("Possible self-referral", { exact: true })).toHaveCount(1);
    await admin.page.getByRole("button", { name: "Approve all" }).click();
    await expect(admin.page.getByRole("dialog")).toContainText(/\d+ flagged items? (is|are) left out/);
    await admin.page.keyboard.press("Escape");
    await expect(admin.page.getByRole("dialog")).toBeHidden();

    await admin.page
      .getByRole("button", { name: `Approve commission of ${maria.code} for order ${orderNumber}` })
      .first()
      .click();
    await expect(admin.page.getByText("Approved 1 item.")).toBeVisible();
    await expect(table.getByRole("link", { name: orderNumber, exact: true })).toHaveCount(1);

    // Flagged items are left out of "Approve all": once not a fast delivery, it is included.
    await backdateDelivered(orderNumber, 8, 72);
    await admin.page.reload();
    await expect(table.getByRole("row").filter({ hasText: orderNumber })).not.toContainText("Fast delivery");

    await admin.page.getByRole("button", { name: "Approve all" }).click();
    const dialog = admin.page.getByRole("dialog");
    await dialog.getByRole("button", { name: "Approve all" }).click();
    // The dialog closes when the action returns; until then the table behind it is hidden.
    await expect(dialog).toBeHidden();
    await expect(orderLinks).toHaveCount(0);
    await expect
      .poll(() => earningStatuses(orderNumber))
      .toEqual([
        { kind: "COMMISSION", status: "APPROVED", approved: true },
        { kind: "EARNING", status: "APPROVED", approved: true },
      ]);
  } finally {
    await setRole(admin.email, "CUSTOMER");
  }

  // A customer cannot open the admin page.
  await page.goto("/admin/earnings");
  await expect(page).not.toHaveURL(/\/admin\/earnings/);
});
