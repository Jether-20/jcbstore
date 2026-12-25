import { expect, test, type Page } from "@playwright/test";
import { loadEnvConfig } from "@next/env";

// US-09: the demo store after `npm run db:seed`. Read-only: it never changes seeded data, so it
// can run again and again. Skipped when SEED_DEMO_PASSWORD is not set (the seed needs it too).
loadEnvConfig(process.cwd());
const PASSWORD = process.env.SEED_DEMO_PASSWORD ?? "";
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;

test.skip(PASSWORD.length < 8, "SEED_DEMO_PASSWORD is not set; run the seed first");
test.describe.configure({ timeout: 60_000 });

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function login(page: Page, email: string) {
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeEnabled();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
}

test("the store shows the seeded products with images, peso prices and stores", async ({ page }) => {
  await page.goto("/products?category=coffee");
  const latte = page.getByRole("article").filter({ hasText: "Iced Spanish Latte" });
  await expect(latte).toContainText("₱165.00");
  await expect(latte).toContainText("Brew Haven Coffee");
  await expect(latte.getByRole("img", { name: "Iced Spanish Latte" })).toBeVisible();
  await expect(page.getByRole("article").filter({ hasText: "Brew Haven Coffee" })).toHaveCount(5);

  await page.goto("/products?category=pastries-and-bread");
  const pandesal = page.getByRole("article").filter({ hasText: "Pan de Sal (10)" });
  await expect(pandesal.getByRole("button", { name: "Out of stock" })).toBeDisabled();

  await page.goto("/products/woven-abaca-bag");
  await expect(page.getByRole("heading", { name: "Woven Abaca Bag" })).toBeVisible();
  await expect(page.getByText("₱1,250.00")).toBeVisible();
  await expect(page.getByRole("link", { name: "Lakad Lifestyle", exact: true })).toHaveAttribute(
    "href",
    "/store/lakad-lifestyle",
  );
});

const APPROVED = [
  ["brewhaven@jcbstore.test", 9],
  ["sweetcrumbs@jcbstore.test", 12],
  ["habi@jcbstore.test", 8],
  ["lakad@jcbstore.test", 8],
  ["gadgetnook@jcbstore.test", 8],
] as const;

for (const [email, count] of APPROVED) {
  test(`${email} logs in and manages ${count} products`, async ({ page }) => {
    await login(page, email);
    await page.goto("/merchant/products");
    await expect(page).toHaveURL("/merchant/products");
    await expect(page.getByRole("link", { name: new RegExp(`^All ${count}$`) })).toBeVisible();
  });
}

test("Lola Nena logs in and is still waiting for approval", async ({ page }) => {
  await login(page, "lolanena@jcbstore.test");
  await page.goto("/merchant/products");
  await expect(page).toHaveURL("/account");
  await page.goto("/account/become-merchant");
  await expect(page.getByText("Pending review")).toBeVisible();
});
