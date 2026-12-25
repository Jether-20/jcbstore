import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  backdateDelivered,
  createProduct,
  deactivateProducts,
  disconnect,
  earningStatuses,
  findOrder,
  isRefundDated,
  markDelivered,
  productStock,
  setAffiliateCode,
  setAffiliateStatus,
  setMerchantStatus,
  setRole,
} from "./helpers/db";

// US-32 An admin refunds a full paid order, US-44 only within the 24-hour return window. Each run
// makes its own merchant, affiliate and product. Ordering and paying go through the UI; delivery is
// set in the database (covered in payment.spec.ts). A payout request or paid money on a refundable
// order cannot happen once approval waits for the window; refund-order.test.ts still covers both.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
// Fee 5%, commission 10%. ₱300: merchant ₱255, commission ₱30.
const SMALL = { name: `Zz ${RUN} Puto`, slug: `${RUN}-puto`, priceCentavos: 30_000, stock: 10 };
type Product = typeof SMALL;

let merchant: { page: Page; email: string };
let affiliate: { page: Page; email: string; code: string };
let admin: { page: Page; email: string };
let smallId: string;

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
  merchant = await register(browser, "refund.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Kakanin`, `${RUN}-kakanin`);
  smallId = await createProduct(merchant.email, { ...SMALL, categoryId });

  const code = `ZZ${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
  affiliate = { ...(await register(browser, "refund.affiliate")), code };
  await setAffiliateStatus(affiliate.email, "APPROVED");
  await setAffiliateCode(affiliate.email, code);

  admin = await register(browser, "refund.admin");
  await setRole(admin.email, "ADMIN");
});

test.afterAll(async () => {
  if (admin) await setRole(admin.email, "CUSTOMER");
  for (const user of [merchant, affiliate, admin]) await user?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** A customer buys `product` through the affiliate's link and pays. Returns the order number. */
async function referredPaidOrder(browser: Browser, product: Product): Promise<string> {
  const { page } = await register(browser, "refund.buyer");
  await page.goto(`/products/${product.slug}?ref=${affiliate.code.toLowerCase()}`);
  await expect(page).toHaveURL(`/products/${product.slug}`);
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "jcb_ref")?.value ?? "")
    .toMatch(new RegExp(`^${affiliate.code}\\.`));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Juan Dela Cruz");
  await page.getByLabel("Address").fill("123 Rizal St., Brgy. Lahug, Cebu City");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("button", { name: "Pay with GCash" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_/);
  const orderNumber = (await page.getByText(/^Order JCB-/).textContent())!.replace("Order ", "").trim();
  await page.getByRole("button", { name: /^Pay ₱/ }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  await page.context().close();
  return orderNumber;
}

/** Opens the admin's refund dialog on the order page; returns the dialog. */
async function openRefund(page: Page, orderNumber: string) {
  await page.goto(`/admin/orders/${orderNumber}`);
  await page.getByRole("button", { name: "Refund order" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: `Refund order ${orderNumber}?` })).toBeVisible();
  return dialog;
}

test("a refund and the merchant's ship at the same moment: the refund wins, stock stays out", async ({ browser }) => {
  const orderNumber = await referredPaidOrder(browser, SMALL);
  expect(await productStock(smallId)).toBe(9);

  await merchant.page.goto("/merchant/orders");
  await merchant.page
    .getByRole("link", { name: `View order ${orderNumber}` })
    .first()
    .click();
  await expect(merchant.page.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();

  const dialog = await openRefund(admin.page, orderNumber);
  await expect(dialog).toContainText("The whole order (₱300.00) is refunded.");
  // US-43 security review M1: the dialog checks the order before the admin sends money.
  await expect(
    dialog.getByText("Ready to refund: send ₱300.00 to the customer in GCash.", { exact: false }),
  ).toBeVisible();
  await expect(dialog.getByText(/already paid out/)).toHaveCount(0);

  // US-43: the GCash reference of the money returned is required; a bad one stays in the dialog.
  await dialog.getByLabel("GCash reference number").fill("12");
  await dialog.getByRole("button", { name: "Refund order" }).click();
  await expect(dialog.getByText("Enter the GCash reference number: 6 to 30 letters, digits or dashes.")).toBeVisible();
  // Unique across refunds, so each run uses its own; letters are saved uppercased, spaces dropped.
  const reference = `rf-${RUN}`;
  await dialog.getByLabel("GCash reference number").fill(` ${reference} `);

  // Both confirm together; whichever the database runs first, the order ends refunded.
  await Promise.all([
    dialog.getByRole("button", { name: "Refund order" }).click(),
    merchant.page.getByRole("button", { name: "Mark as shipped" }).click(),
  ]);
  await expect(
    admin.page.getByText(`Order ${orderNumber} refunded with GCash reference ${reference.toUpperCase()}.`),
  ).toBeVisible();

  const rows = await findOrder(orderNumber);
  expect(rows?.map((r) => [r.status, r.merchant_order_status])).toEqual([["REFUNDED", "REFUNDED"]]);
  expect(await isRefundDated(orderNumber)).toBe(true);
  expect((await earningStatuses(orderNumber)).map((r) => [r.kind, r.status])).toEqual([
    ["COMMISSION", "REVERSED"],
    ["EARNING", "REVERSED"],
  ]);
  // Stock is not put back (BR-11).
  expect(await productStock(smallId)).toBe(9);

  // No refund button any more; the page shows the refund date.
  await admin.page.reload();
  await expect(admin.page.getByRole("button", { name: "Refund order" })).toHaveCount(0);
  // US-43: who refunded it and the reference.
  await expect(
    admin.page.getByText(new RegExp(`^Refunded .+ by .+ · GCash reference ${reference.toUpperCase()}$`)),
  ).toBeVisible();
  await merchant.page.reload();
  await expect(merchant.page.getByRole("button", { name: "Mark as shipped" })).toHaveCount(0);
});

test("no refund once the 24-hour return window has passed; the earnings stay (US-44)", async ({ browser }) => {
  const orderNumber = await referredPaidOrder(browser, SMALL);

  // Delivered just now: still refundable, and the dialog says until when.
  await markDelivered(orderNumber, 0, 72);
  const dialog = await openRefund(admin.page, orderNumber);
  await expect(dialog).toContainText(/The return window ends .+; after that the order cannot be refunded\./);
  await dialog.locator("form").getByRole("button", { name: "Cancel" }).click();
  await expect(dialog).toBeHidden();

  // Delivered two days ago: the window has passed. On the page still open, the dialog's check says
  // so before any money is sent, and offers no reference field (US-43 security review M1).
  await backdateDelivered(orderNumber, 2, 72);
  await admin.page.getByRole("button", { name: "Refund order" }).click();
  // The check renews the session cookie, so the page refreshes behind the dialog. Wait for that: the
  // dialog must still be open with the reason afterwards.
  await expect(admin.page.getByText(/^Return window ended .+\. No refund\.$/)).toBeVisible();
  await expect(
    dialog.getByRole("alert").filter({ hasText: "The return window of this order has ended." }),
  ).toBeVisible();
  await expect(dialog.getByLabel("GCash reference number")).toHaveCount(0);
  await admin.page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  // After a reload there is no refund button, only the reason.
  await admin.page.reload();
  await expect(admin.page.getByText(/^Return window ended .+\. No refund\.$/)).toBeVisible();
  await expect(admin.page.getByRole("button", { name: "Refund order" })).toHaveCount(0);

  // Nothing changed: the order stays paid and its earnings wait for approval.
  const rows = await findOrder(orderNumber);
  expect(rows?.map((r) => [r.status, r.merchant_order_status])).toEqual([["PAID", "DELIVERED"]]);
  expect((await earningStatuses(orderNumber)).map((r) => [r.kind, r.status])).toEqual([
    ["COMMISSION", "PENDING"],
    ["EARNING", "PENDING"],
  ]);
});
