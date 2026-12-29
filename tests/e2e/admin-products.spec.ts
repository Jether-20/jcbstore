import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProduct,
  deactivateProducts,
  disconnect,
  setMerchantStatus,
  setRole,
} from "./helpers/db";
import { hydrated } from "./helpers/hydration";

// US-34 An admin sees every product, searches by name, deactivates a bad listing (the merchant
// cannot show it again) and activates it again. Each run makes its own merchant and product.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const PRODUCT = { name: `Zz ${RUN} Fake Pearls`, slug: `${RUN}-fake-pearls`, priceCentavos: 49_900, stock: 7 };
// A product its merchant already hid (security review M1).
const HIDDEN = { name: `Zz ${RUN} Old Bangles`, slug: `${RUN}-old-bangles`, priceCentavos: 25_000, stock: 3 };

let merchant: { page: Page; email: string };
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
  merchant = await register(browser, "adminproducts.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Jewelry`, `${RUN}-jewelry`);
  await createProduct(merchant.email, { ...PRODUCT, categoryId });
  await deactivateProduct(await createProduct(merchant.email, { ...HIDDEN, categoryId }));
  admin = await register(browser, "adminproducts.admin");
  await setRole(admin.email, "ADMIN");
});

test.afterAll(async () => {
  if (admin) await setRole(admin.email, "CUSTOMER");
  for (const user of [merchant, admin]) await user?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** Searches the admin list by name, typed in capitals (search ignores case); returns the one row. */
async function findRow(page: Page, name = PRODUCT.name) {
  await page.goto("/admin/products");
  await page.getByRole("searchbox", { name: "Search products by name" }).fill(name.toUpperCase());
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page).toHaveURL(/\/admin\/products\?q=/);
  const rows = page.locator("tbody tr");
  await expect(rows).toHaveCount(1);
  // The search loads a new page: a click before it hydrates would not open the dialog.
  await hydrated(rows.first().getByRole("button"));
  return rows.first();
}

/** The merchant's own product list row for this run's product. */
const merchantRow = (page: Page) => page.getByRole("row").filter({ hasText: PRODUCT.name });

test("an admin deactivates a listing; the store hides it and the merchant cannot show it again", async () => {
  const { page } = admin;
  await page.goto("/admin/products");
  await expect(page.getByRole("link", { name: "Products", exact: true })).toHaveAttribute("aria-current", "page");

  // Search ignores case; the row shows the store, category, price, stock and status.
  let row = await findRow(page);
  await expect(row).toContainText(PRODUCT.name);
  await expect(row).toContainText(`Zz ${RUN} Jewelry`);
  await expect(row.getByRole("cell").nth(3)).toHaveText("₱499.00");
  await expect(row.getByRole("cell").nth(4)).toHaveText("7");
  await expect(row).toContainText("Active");

  await row.getByRole("button", { name: `Deactivate ${PRODUCT.name}` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Deactivate this product?" })).toBeVisible();
  await expect(dialog).toContainText("The merchant cannot activate it again");
  await dialog.getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText(/^Product deactivated\./)).toBeVisible();
  await expect(row).toContainText("Deactivated by admin");
  await expect(row.getByRole("button", { name: `Activate ${PRODUCT.name}` })).toBeVisible();

  // Gone from the store.
  const response = await merchant.page.goto(`/products/${PRODUCT.slug}`);
  expect(response?.status()).toBe(404);

  // The merchant sees why, and has no Activate in the row menu.
  await merchant.page.goto("/merchant/products");
  const mine = merchantRow(merchant.page);
  await expect(mine).toContainText("Deactivated by admin");
  await mine.getByRole("button", { name: `Actions for ${PRODUCT.name}` }).click();
  await expect(merchant.page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await expect(merchant.page.getByRole("menuitem", { name: "Activate" })).toHaveCount(0);
  await merchant.page.keyboard.press("Escape");

  // The admin activates it again: back in the store, and the merchant manages it again.
  row = await findRow(page);
  await row.getByRole("button", { name: `Activate ${PRODUCT.name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Activate" }).click();
  await expect(page.getByText("Product activated. It is back to how its merchant had it.")).toBeVisible();
  await expect(row).toContainText("Active");
  expect((await merchant.page.goto(`/products/${PRODUCT.slug}`))?.status()).toBe(200);
  await merchant.page.goto("/merchant/products");
  await expect(merchantRow(merchant.page)).not.toContainText("Deactivated by admin");
});

test("activating a product its merchant had hidden keeps it hidden", async () => {
  const { page } = admin;
  let row = await findRow(page, HIDDEN.name);
  await expect(row).toContainText("Inactive");
  await row.getByRole("button", { name: `Deactivate ${HIDDEN.name}` }).click();
  await expect(page.getByRole("dialog")).toContainText("Its merchant already hid it.");
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(row).toContainText("Deactivated by admin");

  row = await findRow(page, HIDDEN.name);
  await row.getByRole("button", { name: `Activate ${HIDDEN.name}` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Activate" }).click();
  await expect(page.getByText("Product activated. It is back to how its merchant had it.")).toBeVisible();
  await expect(row).toContainText("Inactive");
  expect((await merchant.page.goto(`/products/${HIDDEN.slug}`))?.status()).toBe(404);
});

test("a search with no match says so", async () => {
  await admin.page.goto(`/admin/products?q=${RUN}-nothing-like-this`);
  await expect(admin.page.getByText(`No products match “${RUN}-nothing-like-this”.`)).toBeVisible();
  await admin.page.getByRole("link", { name: "Clear search" }).click();
  await expect(admin.page).toHaveURL("/admin/products");
});

test("a customer cannot open the admin products page", async ({ browser }) => {
  const { page } = await register(browser, "adminproducts.customer");
  await page.goto("/admin/products");
  await expect(page).not.toHaveURL(/\/admin\/products/);
  await page.context().close();
});
