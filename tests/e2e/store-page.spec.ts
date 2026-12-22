import { expect, test, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProduct,
  deactivateProducts,
  disconnect,
  setMerchantStatus,
  storeName,
  storeSlug,
} from "./helpers/db";

// US-37 The public store page: the store name, description and its active products, 12 per page,
// newest first. Only APPROVED stores; the product page links here. Each run makes its own merchant.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const COUNT = 13;
const product = (n: number) => ({ name: `Zz ${RUN} Candle ${n}`, slug: `${RUN}-candle-${n}` });
const HIDDEN = { name: `Zz ${RUN} Old Candle`, slug: `${RUN}-old-candle` };

let page: Page;
let email: string;
let slug: string;
let name: string;

test.describe.configure({ timeout: 120_000, mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  page = await context.newPage();
  email = unique("storepage.merchant");
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");

  await setMerchantStatus(email, "APPROVED");
  [slug, name] = await Promise.all([storeSlug(email), storeName(email)]);
  const categoryId = await createCategory(`Zz ${RUN} Candles`, `${RUN}-candles`);
  await deactivateProduct(await createProduct(email, { ...HIDDEN, categoryId }));
  // One by one, so each is newer than the one before.
  for (let n = 1; n <= COUNT; n++) await createProduct(email, { ...product(n), categoryId });
});

test.afterAll(async () => {
  await page?.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

const cards = () => page.getByRole("article");

test("shows the store and its active products, 12 per page, newest first", async () => {
  await page.goto(`/store/${slug}`);
  await expect(page).toHaveTitle(new RegExp(name));
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
  await expect(page.getByText("Created by an e2e test.")).toBeVisible();
  await expect(page.getByText(`${COUNT} products`)).toBeVisible();
  await expect(cards()).toHaveCount(12);
  await expect(cards().first()).toContainText(product(COUNT).name);
  await expect(page.getByText(HIDDEN.name)).toHaveCount(0);
  // The contact and GCash numbers are never shown (Product Owner decision, Dec 22).
  await expect(page.getByText("09170000000")).toHaveCount(0);

  await page.getByRole("navigation", { name: "Pagination" }).getByRole("link", { name: "Page 2", exact: true }).click();
  await expect(page).toHaveURL(`/store/${slug}?page=2`);
  await expect(cards()).toHaveCount(1);
  await expect(cards().first()).toContainText(product(1).name);

  // A page past the end goes to the last page.
  await page.goto(`/store/${slug}?page=99`);
  await expect(page).toHaveURL(`/store/${slug}?page=2`);
});

test("the product page's store name links to the store page", async () => {
  await page.goto(`/products/${product(1).slug}`);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page).toHaveURL(`/store/${slug}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
});

test("a pending, rejected or suspended store is not found", async () => {
  for (const status of ["SUSPENDED", "PENDING", "REJECTED"] as const) {
    await setMerchantStatus(email, status, status === "REJECTED" ? "Not a real store." : undefined);
    expect((await page.request.get(`/store/${slug}`)).status()).toBe(404);
  }
  expect((await page.request.get(`/store/${RUN}-no-such-store`)).status()).toBe(404);
});
