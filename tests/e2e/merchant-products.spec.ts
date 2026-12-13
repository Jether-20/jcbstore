import { expect, test, type Browser, type Page } from "@playwright/test";
import sharp from "sharp";
import {
  createCategory,
  createProduct,
  deleteCategories,
  deleteProducts,
  disconnect,
  setMerchantStatus,
} from "./helpers/db";

// US-08 Merchant products. Each test registers its own account; product and category names carry a
// per-run tag so they can be found and removed afterwards.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

let categoryId: string;
const CATEGORY = { name: `Zz ${RUN} Cakes`, slug: `${RUN}-cakes` };

// Several accounts, uploads and image processing per test: allow more than the default 30 s.
test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  categoryId = await createCategory(CATEGORY.name, CATEGORY.slug);
});

test.afterAll(async () => {
  await deleteProducts(RUN);
  await deleteCategories(RUN);
  await disconnect();
});

async function newUser(browser: Browser, local: string, mobile = false): Promise<{ page: Page; email: string }> {
  const context = await browser.newContext({
    extraHTTPHeaders: { "x-forwarded-for": randomIp() },
    ...(mobile ? { viewport: { width: 390, height: 844 } } : {}),
  });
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

async function newMerchant(browser: Browser, local: string, mobile = false) {
  const user = await newUser(browser, local, mobile);
  await setMerchantStatus(user.email, "APPROVED");
  return user;
}

async function photo(format: "jpeg" | "png" = "jpeg") {
  return sharp({ create: { width: 1000, height: 1000, channels: 3, background: { r: 140, g: 80, b: 200 } } })
    [format]()
    .toBuffer();
}

async function uploadImage(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.locator("#image-upload").setInputFiles(file);
}

/** Fill the product form and upload one image. */
async function fillProduct(page: Page, values: { name: string; price: string; stock: string }) {
  await page.getByLabel("Product name").fill(values.name);
  await page.getByLabel("Description").fill("Creamy ube cheesecake on a graham crust, 8 inches.");
  await page.getByLabel("Category").selectOption({ label: CATEGORY.name });
  await page.getByLabel("Price (₱)").fill(values.price);
  await page.getByLabel("Stock").fill(values.stock);
  await uploadImage(page, { name: "cake.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByRole("list", { name: "Product images" }).getByRole("img")).toHaveCount(1);
}

async function rowAction(page: Page, name: string, action: string) {
  await page
    .getByRole("button", { name: `Actions for ${name}` })
    .first()
    .click();
  await page.getByRole("menuitem", { name: action }).click();
}

test("an approved merchant adds a product and it shows in the store with a peso price", async ({ browser }) => {
  const { page } = await newMerchant(browser, "baker");
  await page.goto("/merchant");
  await page.getByRole("navigation", { name: "Merchant" }).getByRole("link", { name: "Products" }).click();
  await expect(page).toHaveURL("/merchant/products");
  await expect(page.getByText("Add your first product to start selling.")).toBeVisible();

  await page.getByRole("link", { name: "Add product" }).click();
  await expect(page).toHaveURL("/merchant/products/new");
  await expect(page.getByLabel("Affiliate commission (%)")).toHaveValue("10");
  const name = `Ube Cheesecake ${RUN} a`;
  await fillProduct(page, { name, price: "1,299.50", stock: "12" });
  await page.getByRole("button", { name: "Add product" }).click();

  await expect(page).toHaveURL("/merchant/products");
  await expect(page.getByText("Product added. It shows in the store now.")).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("₱1,299.50");
  await expect(row).toContainText("12");
  await expect(row).toContainText("10%");
  await expect(row).toContainText("Active");

  // The store: the category filter, the card and the product page.
  await page.goto(`/products?category=${CATEGORY.slug}`);
  const card = page.getByRole("article").filter({ hasText: name });
  await expect(card).toContainText("₱1,299.50");
  await expect(card).toContainText("E2E Store");
  await expect(card.getByRole("img", { name })).toBeVisible();
  await card.getByText(name).click();
  await expect(page.getByRole("heading", { name })).toBeVisible();
  await expect(page.getByText(/Sold by E2E Store/)).toBeVisible();
});

test("the form rejects 99.999, a fake image and keeps what was typed", async ({ browser }) => {
  const { page } = await newMerchant(browser, "careful");
  await page.goto("/merchant/products/new");

  // A text file named .jpg is refused by its bytes on the server.
  await uploadImage(page, { name: "virus.jpg", mimeType: "image/jpeg", buffer: Buffer.from("MZ not an image") });
  await expect(page.getByText("Use a JPEG, PNG or WebP image.")).toBeVisible();
  // An SVG is refused before upload.
  await uploadImage(page, { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(page.getByText("Use JPEG, PNG or WebP images.")).toBeVisible();

  const name = `Ube Cheesecake ${RUN} b`;
  await fillProduct(page, { name, price: "99.999", stock: "-1" });
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page.getByText("Use at most 2 decimal places.")).toBeVisible();
  await expect(page.getByText("Enter a whole number from 0 to 99,999.")).toBeVisible();
  await expect(page.getByLabel("Product name")).toHaveValue(name);
  await expect(page.getByRole("list", { name: "Product images" }).getByRole("img")).toHaveCount(1);

  await page.getByLabel("Price (₱)").fill("99.99");
  await page.getByLabel("Stock").fill("0");
  await page.getByRole("button", { name: "Add product" }).click();
  await expect(page).toHaveURL("/merchant/products");
  await expect(page.getByRole("row", { name: new RegExp(name) })).toContainText("₱99.99");

  // Stock 0: shown as out of stock in the store.
  await page.goto(`/products?category=${CATEGORY.slug}`);
  const card = page.getByRole("article").filter({ hasText: name });
  await expect(card.getByText("Out of stock").first()).toBeVisible();
  await expect(card.getByRole("button", { name: "Out of stock" })).toBeDisabled();
});

test("a merchant edits price and stock, then deactivates and activates the product", async ({ browser }) => {
  const { page, email } = await newMerchant(browser, "editor");
  const name = `Leche Flan ${RUN} c`;
  const slug = `${RUN}-leche-flan-c`;
  await createProduct(email, { name, slug, categoryId });

  await page.goto("/merchant/products");
  await rowAction(page, name, "Edit");
  await expect(page.getByLabel("Price (₱)")).toHaveValue("950.00");
  await page.getByLabel("Price (₱)").fill("180");
  await page.getByLabel("Stock").fill("25");
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL("/merchant/products");
  await expect(page.getByText("Product saved.")).toBeVisible();
  const row = page.getByRole("row", { name: new RegExp(name) });
  await expect(row).toContainText("₱180.00");
  await expect(row).toContainText("25");

  // Deactivate: hidden from the store, still in the merchant's Inactive tab.
  await rowAction(page, name, "Deactivate");
  await page.getByRole("dialog").getByRole("button", { name: "Deactivate" }).click();
  await expect(page.getByText("Product deactivated. It is hidden from the store.")).toBeVisible();
  await expect(row).toContainText("Inactive");
  expect((await page.request.get(`/products/${slug}`)).status()).toBe(404);
  await page.getByRole("link", { name: /Inactive 1/ }).click();
  await expect(page.getByRole("row", { name: new RegExp(name) })).toBeVisible();

  // Activate: back in the store.
  await rowAction(page, name, "Activate");
  await page.getByRole("dialog").getByRole("button", { name: "Activate" }).click();
  await expect(page.getByText("Product activated. It shows in the store again.")).toBeVisible();
  expect((await page.request.get(`/products/${slug}`)).status()).toBe(200);
});

test("a merchant cannot open another merchant's product", async ({ browser }) => {
  const owner = await newMerchant(browser, "owner");
  const id = await createProduct(owner.email, { name: `Bibingka ${RUN} d`, slug: `${RUN}-bibingka-d`, categoryId });

  const { page } = await newMerchant(browser, "intruder");
  const response = await page.goto(`/merchant/products/${id}/edit`);
  expect(response?.status()).toBe(404);
  await page.goto("/merchant/products");
  await expect(page.getByText(`Bibingka ${RUN} d`)).toHaveCount(0);
});

test("a suspended merchant's products are hidden and the merchant is locked out", async ({ browser }) => {
  const { page, email } = await newMerchant(browser, "suspended");
  const slug = `${RUN}-biko-e`;
  await createProduct(email, { name: `Biko ${RUN} e`, slug, categoryId });
  expect((await page.request.get(`/products/${slug}`)).status()).toBe(200);

  await setMerchantStatus(email, "SUSPENDED");
  expect((await page.request.get(`/products/${slug}`)).status()).toBe(404);
  await page.goto("/products");
  await expect(page.getByText(`Biko ${RUN} e`)).toHaveCount(0);
  await page.goto("/merchant/products");
  await expect(page).toHaveURL("/account");
});

test("a pending applicant cannot manage products", async ({ browser }) => {
  const { page, email } = await newUser(browser, "pending");
  await setMerchantStatus(email, "PENDING");
  await page.goto("/merchant/products/new");
  await expect(page).toHaveURL("/account");
});

test("on a phone the sidebar is a menu and products are cards", async ({ browser }) => {
  const { page, email } = await newMerchant(browser, "mobile", true);
  const name = `Puto ${RUN} f`;
  await createProduct(email, { name, slug: `${RUN}-puto-f`, categoryId });

  await page.goto("/merchant");
  await page.getByRole("button", { name: "Store menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Products" }).click();
  await expect(page).toHaveURL("/merchant/products");
  const item = page.getByRole("list", { name: "Products" }).getByRole("listitem").filter({ hasText: name });
  await expect(item).toContainText("₱950.00 · 10 in stock");
});
