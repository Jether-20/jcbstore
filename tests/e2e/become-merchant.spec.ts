import { expect, test, type Page } from "@playwright/test";
import { disconnect, setMerchantStatus, setRole } from "./helpers/db";

// US-06 Apply as merchant. Each test registers its own account (unique email); store names carry
// a per-run tag so parallel tests and earlier runs never clash.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `Zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const DESCRIPTION = "Small-batch coffee roasted in Baguio every week.";

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

test.afterAll(async () => {
  await disconnect();
});

async function register(page: Page, local: string) {
  const email = unique(local);
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  return email;
}

async function fillApplication(page: Page, storeName: string) {
  await page.getByLabel("Store name").fill(storeName);
  await page.getByLabel("Store description").fill(DESCRIPTION);
  await page.getByLabel("Contact number", { exact: true }).fill("+63 917 123 4567");
  await page.getByLabel("My GCash number is the same as my contact number").check();
}

test("a customer applies from the account page and sees Pending review", async ({ page }) => {
  await register(page, "new.merchant");
  await page.goto("/account");
  await page.getByRole("link", { name: "Become a merchant" }).click();
  await expect(page).toHaveURL("/account/become-merchant");

  const storeName = `${RUN} Kape Kalye`;
  await fillApplication(page, `  ${storeName} `);
  await expect(page.getByLabel("GCash payout number")).toBeHidden();
  await page.getByRole("button", { name: "Send application" }).click();

  await expect(page.getByText("Pending review")).toBeVisible();
  await expect(page.getByText(storeName, { exact: true })).toBeVisible();
  // Saved in the 09 form and shown grouped; the GCash number is the contact number.
  await expect(page.getByText("0917 123 4567")).toHaveCount(2);

  // A second application is not possible: after a reload there is still no form.
  await page.reload();
  await expect(page.getByText("Pending review")).toBeVisible();
  await expect(page.getByRole("button", { name: /Send application/ })).toHaveCount(0);
});

test("errors keep what was typed; a store name in another case is taken", async ({ page }) => {
  const storeName = `${RUN} Sweet Spot`;
  await register(page, "first.owner");
  await page.goto("/account/become-merchant");
  await fillApplication(page, storeName);
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();

  await page.context().clearCookies();
  await register(page, "second.owner");
  await page.goto("/account/become-merchant");
  await page.getByLabel("Store name").fill("<script>alert(1)</script>");
  await page.getByLabel("Store description").fill("Too short");
  await page.getByLabel("Contact number", { exact: true }).fill("(02) 8123 4567");
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Start with a letter or number.", { exact: false })).toBeVisible();
  await expect(page.getByText("Use at least 20 characters.")).toBeVisible();
  await expect(page.getByText("Enter a mobile number like 0917 123 4567.")).toHaveCount(1);
  await expect(page.getByText("Enter your GCash number.")).toHaveCount(0);
  await expect(page.getByLabel("Store description")).toHaveValue("Too short");

  await fillApplication(page, storeName.toUpperCase());
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("This store name is already taken.")).toBeVisible();
  await expect(page.getByLabel("Store name")).toHaveValue(storeName.toUpperCase());
});

test("a rejected applicant sees the reason and can apply again", async ({ page }) => {
  const email = await register(page, "rejected.owner");
  await setMerchantStatus(email, "REJECTED", "Please add what you sell.");

  await page.goto("/account/become-merchant");
  await expect(page.getByText("Rejected", { exact: true })).toBeVisible();
  await expect(page.getByText("Reason: Please add what you sell.")).toBeVisible();
  await expect(page.getByLabel("Store name")).toHaveValue(/^E2E Store /);

  await page.getByLabel("Store name").fill(`${RUN} Second Try`);
  await page.getByLabel("Store description").fill(DESCRIPTION);
  await page.getByRole("button", { name: "Send application again" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();
  await expect(page.getByText("Please add what you sell.")).toHaveCount(0);
});

test("an approved merchant gets the dashboard link instead of the form", async ({ page }) => {
  const email = await register(page, "approved.owner");
  await setMerchantStatus(email, "APPROVED");

  await page.goto("/account");
  await expect(page.getByRole("link", { name: "Become a merchant" })).toHaveCount(0);
  await page.goto("/account/become-merchant");
  await expect(page.getByText("Approved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Go to merchant dashboard" }).click();
  await expect(page).toHaveURL("/merchant");
});

test("a suspended merchant cannot apply again", async ({ page }) => {
  const email = await register(page, "suspended.owner");
  await setMerchantStatus(email, "SUSPENDED");
  await page.goto("/account/become-merchant");
  await expect(page.getByText("Suspended", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Send application/ })).toHaveCount(0);
});

test("an admin cannot apply", async ({ page }) => {
  const email = await register(page, "admin.applicant");
  try {
    await setRole(email, "ADMIN");
    await page.goto("/account/become-merchant");
    await expect(page.getByText("Admin accounts cannot apply as merchants.")).toBeVisible();
    await expect(page.getByLabel("Store name")).toHaveCount(0);
  } finally {
    // Never leave a test account (known password) as ADMIN, even when the test fails.
    await setRole(email, "CUSTOMER");
  }
});

test("a guest is sent to login and comes back to the form; the home page links to it", async ({ page, context }) => {
  const email = await register(page, "come.back.seller");
  await context.clearCookies();

  await page.goto("/");
  await page.getByRole("link", { name: "Sell with us" }).click();
  await expect(page).toHaveURL("/login?next=%2Faccount%2Fbecome-merchant");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/account/become-merchant");
  await expect(page.getByLabel("Store name")).toBeVisible();
});

test("the form works on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await register(page, "phone.seller");
  await page.goto("/account/become-merchant");
  await fillApplication(page, `${RUN} Pocket Shop`);
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();
});
