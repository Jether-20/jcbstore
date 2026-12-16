import { expect, test, type Page } from "@playwright/test";
import { findOrder } from "./helpers/db";

// US-14 Checkout creates order and merchant orders; US-15 Pay with GCash (simulated).
// Uses two seeded products of different merchants.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";

test.describe.configure({ timeout: 90_000 });

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function add(page: Page, slug: string) {
  await page.goto(`/products/${slug}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
}

test("a guest logs in at checkout and places one order with a merchant order per store", async ({ page }) => {
  const email = unique("checkout");
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await page.context().clearCookies();

  // As a guest: fill the cart, then checkout asks for login and comes back.
  await add(page, "iced-spanish-latte"); // Brew Haven Coffee, ₱165
  await add(page, "ube-cheesecake"); // Sweet Crumbs Bakery, ₱950
  await page.goto("/cart");
  await page.getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL(/\/login\?next=%2Fcheckout/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/checkout");

  const summary = page.getByRole("complementary", { name: "Summary" });
  await expect(summary.getByText("Brew Haven Coffee")).toBeVisible();
  await expect(summary.getByText("Sweet Crumbs Bakery")).toBeVisible();
  await expect(summary.getByText("₱1,115.00")).toHaveCount(2);

  // Validation: a bad phone number is shown under its field.
  await page.getByLabel("Full name").fill("Juan Dela Cruz");
  await page.getByLabel("Address").fill("123 Rizal St., Brgy. Lahug, Cebu City");
  await page.getByLabel("Mobile number").fill("12345");
  await page.getByRole("button", { name: "Pay with GCash" }).click();
  await expect(page.getByText("Enter a mobile number like 0917 123 4567.")).toBeVisible();

  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("button", { name: "Pay with GCash" }).click();

  // The simulated GCash page (US-15): test payment, total and order number.
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_[0-9a-f-]{36}$/);
  const payUrl = page.url();
  await expect(page.getByText("Test payment. No real money is charged.")).toBeVisible();
  await expect(page.getByText("₱1,115.00", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Pay ₱1,115.00" })).toBeVisible();

  // US-14: one PENDING order with one merchant order per store, before any payment.
  const orderNumber = (await page.getByText(/^Order JCB-\d{8}-\d{4,}$/).textContent())!.replace("Order ", "");
  const rows = await findOrder(orderNumber);
  expect(rows).toEqual([
    expect.objectContaining({
      status: "PENDING",
      total_centavos: 111_500,
      shipping_phone: "09171234567",
      merchant_order_status: "AWAITING_PAYMENT",
      subtotal_centavos: 16_500,
      items: 1,
    }),
    expect.objectContaining({ merchant_order_status: "AWAITING_PAYMENT", subtotal_centavos: 95_000, items: 1 }),
  ]);

  // Cancel, so the seeded stock is never used up (paying is tested in payment.spec.ts).
  await page.getByRole("button", { name: "Cancel payment" }).click();
  await expect(page).toHaveURL(`/checkout/result?order=${orderNumber}`);
  await expect(page.getByRole("heading", { name: "Payment not completed" })).toBeVisible();

  // Another customer cannot open this payment page.
  await page.context().clearCookies();
  await page.goto("/register");
  await page.getByLabel("Email").fill(unique("checkout.intruder"));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await page.goto(payUrl);
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByRole("button", { name: /^Pay / })).toHaveCount(0);
});

test("another customer's order number is not found", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Email").fill(unique("checkout.other"));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");

  // The page streams behind a loading skeleton, so the status is 200; the not-found page is shown.
  await page.goto("/checkout/result?order=JCB-20261216-0001");
  await expect(page.getByText("This page could not be found.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Waiting for confirmation" })).toHaveCount(0);
});

test("an empty cart goes back to the cart page", async ({ page }) => {
  await page.goto("/register");
  await page.getByLabel("Email").fill(unique("checkout.empty"));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");

  await page.goto("/checkout");
  await expect(page).toHaveURL("/cart");
  await expect(page.getByText("Your cart is empty.")).toBeVisible();
});
