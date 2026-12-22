import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  adminTotals,
  createCategory,
  createProduct,
  deactivateProducts,
  disconnect,
  refundInDb,
  setMerchantStatus,
  setRole,
} from "./helpers/db";

// US-36 Admin dashboard totals. Other tests run in parallel and change the platform totals, so the
// page is checked against the same totals computed in SQL (helpers/db.ts adminTotals), reloading
// until both agree. Ordering and paying go through the UI; the refund is set in the database.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const PUTO = { name: `Zz ${RUN} Puto`, slug: `${RUN}-puto`, priceCentavos: 30_000, stock: 10 };

let admin: { page: Page; email: string };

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
  const merchant = await register(browser, "admindash.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Kakanin`, `${RUN}-kakanin`);
  await createProduct(merchant.email, { ...PUTO, categoryId });
  await merchant.page.context().close();

  admin = await register(browser, "admindash.admin");
  await setRole(admin.email, "ADMIN");
});

test.afterAll(async () => {
  if (admin) await setRole(admin.email, "CUSTOMER");
  await admin?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** A customer buys one `product` and pays. Returns the order number. */
async function paidOrder(browser: Browser, product: { slug: string }): Promise<string> {
  const { page } = await register(browser, "admindash.buyer");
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

/** A stat card's main number: pesos as centavos, counts as they are. */
async function value(page: Page, label: string): Promise<number> {
  const text = (await stat(page, label).locator("p").nth(1).textContent()) ?? "";
  const digits = text.replace(/[^\d.]/g, "");
  return text.includes("₱") ? Math.round(Number(digits) * 100) : Number(digits);
}

/** Reload the dashboard until every card shows what the database holds at that moment. */
async function expectTotalsMatchDatabase(page: Page) {
  await expect
    .poll(
      async () => {
        await page.goto("/admin");
        const shown = {
          sales: await value(page, "Total sales"),
          paidOrders: await value(page, "Paid orders"),
          fees: await value(page, "Platform fees"),
          merchants: await value(page, "Approved merchants"),
          affiliates: await value(page, "Approved affiliates"),
          owed: await value(page, "Owed"),
          openPayouts: await value(page, "Open payout requests"),
        };
        return JSON.stringify(shown) === JSON.stringify(await adminTotals());
      },
      { timeout: 60_000 },
    )
    .toBe(true);
}

test("the dashboard shows the platform totals; a refunded order is not a sale", async ({ browser }) => {
  const { page } = admin;
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(page.getByRole("link", { name: "Dashboard", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(stat(page, "Total sales")).toContainText("Paid orders, not refunded");
  await expectTotalsMatchDatabase(page);

  // A paid order counts; once refunded it leaves sales, fees and paid orders again.
  const orderNumber = await paidOrder(browser, PUTO);
  await expectTotalsMatchDatabase(page);
  await refundInDb(orderNumber);
  await expectTotalsMatchDatabase(page);

  await page.getByRole("link", { name: "See payouts →" }).click();
  await expect(page).toHaveURL("/admin/payouts");
});

test("a customer cannot open the admin dashboard", async ({ browser }) => {
  const { page } = await register(browser, "admindash.customer");
  await page.goto("/admin");
  await expect(page).toHaveURL("/");
  await page.context().close();
});
