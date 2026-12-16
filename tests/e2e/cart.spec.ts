import { expect, test, type Page } from "@playwright/test";

// US-13 Cart with items from many merchants. Uses two seeded products of different merchants.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";

// Several server round trips to a remote database per test.
test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function add(page: Page, slug: string, times = 1) {
  await page.goto(`/products/${slug}`);
  for (let i = 1; i < times; i++) await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
}

const store = (page: Page, name: string) => page.getByRole("region", { name });

async function fillAndCheckCart(page: Page) {
  await add(page, "iced-spanish-latte", 2); // Brew Haven Coffee, ₱165
  await add(page, "ube-cheesecake"); // Sweet Crumbs Bakery, ₱950

  await page.goto("/cart");
  await expect(page.getByRole("heading", { name: "Your cart", level: 1 })).toBeVisible();
  const brew = store(page, "Brew Haven Coffee");
  const crumbs = store(page, "Sweet Crumbs Bakery");
  await expect(brew.getByText("Iced Spanish Latte")).toBeVisible();
  await expect(brew.getByText("₱330.00")).toHaveCount(2); // line total and subtotal
  await expect(crumbs.getByText("Ube Cheesecake")).toBeVisible();
  const summary = page.getByRole("complementary", { name: "Order summary" });
  await expect(summary.getByText("Subtotal (3 items)")).toBeVisible();
  await expect(summary.getByText("₱1,280.00")).toHaveCount(2);

  await brew.getByRole("button", { name: "Increase quantity of Iced Spanish Latte" }).click();
  await expect(brew.getByText("₱495.00")).toHaveCount(2);
  await expect(summary.getByText("₱1,445.00")).toHaveCount(2);

  await crumbs.getByRole("button", { name: "Remove Ube Cheesecake" }).click();
  await expect(crumbs).toHaveCount(0);
  await expect(summary.getByText("Subtotal (3 items)")).toBeVisible();
  await expect(summary.getByText("₱495.00")).toHaveCount(2);

  await brew.getByRole("button", { name: "Remove Iced Spanish Latte" }).click();
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
}

test("a guest cart groups items by merchant and recalculates totals", async ({ page }) => {
  await fillAndCheckCart(page);
});

test("a logged-in customer's cart works the same and is kept in the account", async ({ page, context }) => {
  const email = unique("cart.shopper");
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");

  await fillAndCheckCart(page);

  // The account cart lives in the database: it is still there after logging in again.
  await add(page, "ube-cheesecake");
  await context.clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/cart");
  await expect(store(page, "Sweet Crumbs Bakery").getByText("Ube Cheesecake")).toBeVisible();
});

// US-19 Guest cart moves to account on login.
test("a guest cart moves into the account on login, adding to what is there", async ({ page, context }) => {
  const email = unique("cart.merge");
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await add(page, "iced-spanish-latte"); // account cart: 1 latte

  await context.clearCookies(); // now a guest with an empty cart
  await add(page, "iced-spanish-latte", 2);
  await add(page, "ube-cheesecake");

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/cart");
  await expect(store(page, "Brew Haven Coffee").getByText("₱495.00")).toHaveCount(2); // 1 + 2 lattes
  await expect(store(page, "Sweet Crumbs Bakery").getByText("Ube Cheesecake")).toBeVisible();
  await expect(page.getByText("Subtotal (4 items)")).toBeVisible();

  // The guest cart cookie is cleared after the move.
  expect((await context.cookies()).some((c) => c.name === "jcb_cart")).toBe(false);
});

test("a guest cart moves into a new account on registration", async ({ page }) => {
  await add(page, "ube-cheesecake", 2);
  await page.goto("/register");
  await page.getByLabel("Email").fill(unique("cart.new"));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/cart");
  await expect(store(page, "Sweet Crumbs Bakery").getByText("₱1,900.00")).toHaveCount(2);
});
