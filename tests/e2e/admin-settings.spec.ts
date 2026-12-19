import { expect, test, type Page } from "@playwright/test";
import { disconnect, setRole } from "./helpers/db";

// US-33 Admin settings. The rates are shared by every test that pays an order, so this spec only
// saves the values it found (no lasting change) and checks the validation errors.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";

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

test("an admin edits the rates within the limits (US-33)", async ({ page }) => {
  const email = await register(page, "settings.admin");
  try {
    await setRole(email, "ADMIN");
    await page.goto("/admin/settings");
    await expect(page.getByRole("link", { name: "Settings", exact: true })).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();

    const fee = page.getByLabel("Platform fee (%)");
    const max = page.getByLabel("Maximum commission (%)");
    const min = page.getByLabel("Minimum commission (%)");
    const saved = { fee: await fee.inputValue(), max: await max.inputValue() };

    // Over 50%: an error, nothing saved, the typed value kept.
    await fee.fill("60");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Choose from 0% to 50%.")).toBeVisible();
    await expect(fee).toHaveValue("60");

    // A minimum above the default.
    await fee.fill(saved.fee);
    await min.fill("49");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("The minimum must be at or below the default commission.")).toBeVisible();

    // The saved values themselves are valid: saving them again succeeds.
    await page.reload();
    await expect(fee).toHaveValue(saved.fee);
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText(/Settings saved/)).toBeVisible();
    await expect(max).toHaveValue(saved.max);
  } finally {
    await setRole(email, "CUSTOMER");
  }

  // A customer cannot open the page.
  await page.goto("/admin/settings");
  await expect(page).not.toHaveURL(/\/admin\/settings/);
});
