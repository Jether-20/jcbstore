import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProduct,
  deleteProducts,
  disconnect,
  setMerchantStatus,
} from "./helpers/db";
import { gotoBeforeHydration, hydrated } from "./helpers/hydration";

// US-11b Smart search: typos, more fields, any word order, relevance, and live suggestions.
// Seeded products (docs/seed-data.md) for typos and fields; this run's own products for ranking.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

// Both match "<RUN> bamboo": the lamp by name, the light only by description, so the lamp is the
// better match; the light is cheaper, so "Price: low to high" puts it first.
const LAMP = { name: `Zz ${RUN} Bamboo Lamp`, slug: `${RUN}-bamboo-lamp`, priceCentavos: 90_000 };
const LIGHT = {
  name: `Zz ${RUN} Desk Light`,
  slug: `${RUN}-desk-light`,
  priceCentavos: 40_000,
  description: "A small desk light with a bamboo base.",
};
const HIDDEN = { name: `Zz ${RUN} Bamboo Tray`, slug: `${RUN}-bamboo-tray`, priceCentavos: 30_000 };

// Serial: runs started together have similar RUN tokens, and typo matching would mix their products.
test.describe.configure({ timeout: 90_000, mode: "serial" });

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
  const merchant = await register(browser, "search.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Lighting`, `${RUN}-lighting`);
  await createProduct(merchant.email, { ...LAMP, categoryId });
  await createProduct(merchant.email, { ...LIGHT, categoryId });
  await deactivateProduct(await createProduct(merchant.email, { ...HIDDEN, categoryId }));
  await merchant.page.context().close();
});

test.afterAll(async () => {
  await deleteProducts(RUN);
  await disconnect();
});

/** Names of the products on the list page, in order (after the list has loaded). */
async function resultNames(page: Page): Promise<string[]> {
  const names = page.locator("main .grid a.line-clamp-2");
  await expect(names.first()).toBeVisible();
  return names.allTextContents();
}

test("finds products with small typos and words in any order", async ({ page }) => {
  for (const q of ["cerramic mug", "mug ceramic", "CERAMIC"]) {
    await page.goto(`/products?q=${encodeURIComponent(q)}`);
    expect((await resultNames(page))[0]).toBe("Ceramic Mug Set (2)");
  }
  await page.goto("/products?q=lether");
  const names = await resultNames(page);
  expect(names).toEqual(expect.arrayContaining(["Leather Bifold Wallet", "Leather Sandals"]));
});

test("searches the category, store name and description too", async ({ page }) => {
  await page.goto("/products?q=pastries");
  expect(await resultNames(page)).toContain("Ensaymada (6)");
  await page.goto("/products?q=habi");
  expect(await resultNames(page)).toContain("Ceramic Mug Set (2)");
  await page.goto(`/products?q=${RUN}+base`);
  expect(await resultNames(page)).toEqual([LIGHT.name]);
});

test("ranks a name match first, a chosen sort still wins, and hidden products are not found", async ({ page }) => {
  await page.goto(`/products?q=${RUN}+bamboo`);
  expect(await resultNames(page)).toEqual([LAMP.name, LIGHT.name]);
  await expect(page.getByLabel("Sort")).toHaveValue("relevance");

  await hydrated(page.getByLabel("Sort"));
  await page.getByLabel("Sort").selectOption("price-asc");
  await expect(page).toHaveURL(`/products?q=${RUN}+bamboo&sort=price-asc`);
  await expect(page.locator("main .grid a.line-clamp-2").first()).toHaveText(LIGHT.name);

  // A typo still finds the lamp; the deactivated tray never shows.
  await page.goto(`/products?q=${RUN}+bambo`);
  expect(await resultNames(page)).toContain(LAMP.name);
  expect(await resultNames(page)).not.toContain(HIDDEN.name);
});

test("suggests products while typing; arrows and Enter open one", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "Search products" });
  await hydrated(box);
  await box.fill("cerramic");
  const list = page.getByRole("listbox", { name: "Product suggestions" });
  await expect(list.getByRole("option", { name: /Ceramic Mug Set \(2\)/ })).toBeVisible();
  await expect(list.getByRole("option", { name: "See all results for “cerramic”" })).toBeVisible();

  await box.press("ArrowDown");
  await expect(box).toHaveAttribute("aria-activedescendant", /-0$/);
  await box.press("Enter");
  await expect(page).toHaveURL("/products/ceramic-mug-set");
});

test("Enter searches, Esc closes the list, and no match says so", async ({ page }) => {
  await page.goto("/");
  const box = page.getByRole("combobox", { name: "Search products" });
  await hydrated(box);
  await box.fill(`${RUN} nothing-like-this`);
  await expect(page.getByText(`No products match “${RUN} nothing-like-this”.`)).toBeVisible();

  await box.fill("mug");
  const list = page.getByRole("listbox", { name: "Product suggestions" });
  await expect(list).toBeVisible();
  await box.press("Escape");
  await expect(list).toBeHidden();
  await expect(box).toHaveValue("mug");

  await box.press("Enter");
  await expect(page).toHaveURL("/products?q=mug");
  expect(await resultNames(page)).toContain("Ceramic Mug Set (2)");
});

test("keeps a search typed before the page's JavaScript has loaded", async ({ page }) => {
  const loadScripts = await gotoBeforeHydration(page, "/");
  const box = page.getByRole("combobox", { name: "Search products" });
  await box.fill("cerramic");
  loadScripts();
  await hydrated(box);

  const list = page.getByRole("listbox", { name: "Product suggestions" });
  await expect(list.getByRole("option", { name: /Ceramic Mug Set \(2\)/ })).toBeVisible();
  await expect(box).toHaveValue("cerramic");
});

test("suggestions work in the mobile search", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  // The search bar is always shown under the header, also on mobile.
  const box = page.getByRole("combobox", { name: "Search products" });
  await hydrated(box);
  await box.fill("ensaymda");
  await page.getByRole("option", { name: /Ensaymada \(6\)/ }).click();
  await expect(page).toHaveURL("/products/ensaymada");
});

test("the suggestion API needs 2 characters and returns only what cards show", async ({ request }) => {
  expect(await (await request.get("/api/search/suggest?q=m")).json()).toEqual({ products: [] });
  const { products } = await (await request.get("/api/search/suggest?q=ceramic")).json();
  expect(Object.keys(products[0]).sort()).toEqual([
    "imageUrl",
    "inStock",
    "name",
    "priceCentavos",
    "slug",
    "storeName",
  ]);
  expect(products[0].name).toBe("Ceramic Mug Set (2)");
});
