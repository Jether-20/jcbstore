import { expect, test, type Page } from "@playwright/test";
import {
  createOpenMerchantPayout,
  disconnect,
  payoutGcash,
  setMerchantStatus,
  setRole,
  storeProfileOf,
} from "./helpers/db";
import { gotoBeforeHydration, hydrated } from "./helpers/hydration";

// US-38 A merchant edits their store description, contact number and GCash number. The store name
// and link stay; an open payout request keeps the GCash number it was sent with.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const DESCRIPTION = "Hand-poured soy candles with scents from the Philippine islands.";

let page: Page;
let email: string;

test.describe.configure({ timeout: 120_000, mode: "serial" });

test.beforeAll(async ({ browser }) => {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  page = await context.newPage();
  email = unique("storeprofile.merchant");
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await setMerchantStatus(email, "APPROVED");
});

test.afterAll(async () => {
  await page?.context().close();
  await disconnect();
});

test("keeps a description typed before the page's JavaScript has loaded", async () => {
  const loadScripts = await gotoBeforeHydration(page, "/merchant/store");
  const description = page.getByLabel("Store description");
  await description.fill(DESCRIPTION);
  loadScripts();
  await hydrated(description);
  await expect(description).toHaveValue(DESCRIPTION);
});

test("a merchant edits the store profile; an open payout keeps its GCash number", async () => {
  const before = await storeProfileOf(email);
  const payoutId = await createOpenMerchantPayout(email);

  await page.goto("/merchant/store");
  await expect(page.getByRole("link", { name: "Store", exact: true }).first()).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("definition").first()).toHaveText(before.store_name);
  await expect(page.getByRole("link", { name: `/store/${before.slug}` })).toBeVisible();
  await expect(page.getByLabel("Contact number")).toHaveValue(before.contact_number);

  // Errors show under their fields and nothing is saved.
  await page.getByLabel("Store description").fill("Too short");
  await page.getByLabel("GCash payout number").fill("12345");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Use at least 20 characters.")).toBeVisible();
  await expect(page.getByText("Enter a mobile number like 0917 123 4567.")).toBeVisible();
  expect((await storeProfileOf(email)).description).toBe(before.description);

  await page.getByLabel("Store description").fill(DESCRIPTION);
  await page.getByLabel("Contact number").fill("0918 111 2222");
  await page.getByLabel("GCash payout number").fill("+63 919 333 4444");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Store profile updated.")).toBeVisible();

  const after = await storeProfileOf(email);
  expect(after).toEqual({
    ...before,
    description: DESCRIPTION,
    contact_number: "09181112222",
    gcash_number: "09193334444",
  });
  expect(await payoutGcash(payoutId)).toBe(before.gcash_number);

  // The public store page shows the new description, never the numbers.
  await page.goto(`/store/${before.slug}`);
  await expect(page.getByText(DESCRIPTION)).toBeVisible();
  await expect(page.getByText(/0918|0919/)).toHaveCount(0);

  // The admin sees the open request flagged: the GCash number changed around the request (review L1).
  const context = await page
    .context()
    .browser()!
    .newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  const admin = await context.newPage();
  const adminEmail = unique("storeprofile.admin");
  await admin.goto("/register");
  await admin.getByLabel("Email").fill(adminEmail);
  await admin.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await admin.getByLabel("Confirm password").fill(PASSWORD);
  await admin.getByRole("button", { name: "Create account" }).click();
  await expect(admin).toHaveURL("/");
  await setRole(adminEmail, "ADMIN");
  try {
    await admin.goto("/admin/payouts");
    const row = admin.locator("tbody tr").filter({ hasText: before.store_name });
    await expect(row).toContainText(before.gcash_number);
    await expect(row).toContainText("GCash changed");
  } finally {
    await setRole(adminEmail, "CUSTOMER");
    await context.close();
  }
});

test("a suspended merchant cannot open the store profile", async () => {
  await setMerchantStatus(email, "SUSPENDED");
  await page.goto("/merchant/store");
  await expect(page).toHaveURL("/account");
});
