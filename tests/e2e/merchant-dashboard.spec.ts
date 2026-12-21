import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProducts,
  disconnect,
  refundInDb,
  setMerchantStatus,
} from "./helpers/db";

// US-28 Merchant dashboard: sales, orders to ship, earnings by status and the oldest orders to ship.
// Each run makes its own merchant and products, so the numbers hold only this run's orders.
// Ordering and paying go through the UI; the refund is set in the database (see refund.spec.ts).
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
// Fee 5%: ₱300 gives the merchant ₱285, ₱120 gives ₱114 (no referral, so no commission).
const PUTO = { name: `Zz ${RUN} Puto`, slug: `${RUN}-puto`, priceCentavos: 30_000, stock: 10 };
const KUTSINTA = { name: `Zz ${RUN} Kutsinta`, slug: `${RUN}-kutsinta`, priceCentavos: 12_000, stock: 10 };

let merchant: { page: Page; email: string };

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
  merchant = await register(browser, "dashboard.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Kakanin`, `${RUN}-kakanin`);
  await createProduct(merchant.email, { ...PUTO, categoryId });
  await createProduct(merchant.email, { ...KUTSINTA, categoryId });
});

test.afterAll(async () => {
  await merchant?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** A customer buys one `product` and pays. Returns the order number. */
async function paidOrder(browser: Browser, product: { slug: string }): Promise<string> {
  const { page } = await register(browser, "dashboard.buyer");
  await page.goto(`/products/${product.slug}`);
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

const stat = (page: Page, label: string) =>
  page.locator("[data-slot=card]").filter({ has: page.getByText(label, { exact: true }) });

test("a new store's dashboard shows zeros and nothing to ship", async () => {
  const { page } = merchant;
  await page.goto("/merchant");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(stat(page, "Sales")).toContainText("₱0.00");
  await expect(stat(page, "To ship")).toContainText("0");
  for (const label of ["Pending", "Approved", "Paid", "Reversed"]) {
    await expect(stat(page, label)).toContainText("₱0.00");
  }
  await expect(page.getByText("Nothing to ship. New paid orders show here.")).toBeVisible();
  await expect(page.getByRole("link", { name: "See all →" })).toHaveCount(0);
});

test("sales leave out a refunded order; the oldest orders to ship link to the order", async ({ browser }) => {
  const first = await paidOrder(browser, PUTO);
  const second = await paidOrder(browser, KUTSINTA);
  const refunded = await paidOrder(browser, PUTO);
  await refundInDb(refunded);

  const { page } = merchant;
  await page.goto("/merchant");
  // ₱300 + ₱120 paid; the refunded ₱300 is not a sale.
  await expect(stat(page, "Sales")).toContainText("₱420.00");
  await expect(stat(page, "To ship")).toContainText("2");
  // Earnings: ₱285 + ₱114 pending, the refunded ₱285 reversed.
  await expect(stat(page, "Pending")).toContainText("₱399.00");
  await expect(stat(page, "Reversed")).toContainText("₱285.00");
  await expect(stat(page, "Approved")).toContainText("₱0.00");
  await expect(stat(page, "Paid")).toContainText("₱0.00");

  // Oldest payment first; the refunded order is not listed.
  const table = page.locator("table");
  await expect(table.locator("tbody tr")).toHaveCount(2);
  await expect(table.locator("tbody tr").nth(0)).toContainText(first);
  await expect(table.locator("tbody tr").nth(1)).toContainText(second);
  await expect(table).not.toContainText(refunded);

  await page.getByRole("link", { name: "See all →" }).click();
  await expect(page).toHaveURL("/merchant/orders?status=to_ship");
  await page.goto("/merchant");
  await table.getByRole("link", { name: `View order ${first}` }).click();
  await expect(page.getByRole("heading", { name: `Order ${first}` })).toBeVisible();
});
