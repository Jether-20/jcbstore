import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProducts,
  disconnect,
  orderMoney,
  paymentState,
  productStock,
  setMerchantStatus,
  storeName,
} from "./helpers/db";

// TS-07 (NFR-MAINT-04) The whole purchase: a new customer registers, buys from two merchants in one
// cart, pays with the simulated GCash, and each merchant gets their own paid merchant order and
// pending earning. Each run makes its own two merchants and products, so seeded stock is never used.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const MUG = { name: `Zz ${RUN} Clay Mug`, slug: `${RUN}-clay-mug`, priceCentavos: 25_000, stock: 5 };
const SOAP = { name: `Zz ${RUN} Goat Milk Soap`, slug: `${RUN}-goat-milk-soap`, priceCentavos: 12_000, stock: 5 };

type User = { page: Page; email: string };
let mugMerchant: User;
let soapMerchant: User;
let mugId: string;
let soapId: string;

test.describe.configure({ timeout: 180_000, mode: "serial" });

async function register(browser: Browser, local: string): Promise<User> {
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
  [mugMerchant, soapMerchant] = await Promise.all([
    register(browser, "journey.mugs"),
    register(browser, "journey.soaps"),
  ]);
  await Promise.all([
    setMerchantStatus(mugMerchant.email, "APPROVED"),
    setMerchantStatus(soapMerchant.email, "APPROVED"),
  ]);
  const categoryId = await createCategory(`Zz ${RUN} Home`, `${RUN}-home`);
  mugId = await createProduct(mugMerchant.email, { ...MUG, categoryId });
  soapId = await createProduct(soapMerchant.email, { ...SOAP, categoryId });
});

test.afterAll(async () => {
  for (const user of [mugMerchant, soapMerchant]) await user?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

test("a new customer buys from two merchants and pays with GCash", async ({ browser }) => {
  const [mugStore, soapStore] = await Promise.all([storeName(mugMerchant.email), storeName(soapMerchant.email)]);
  const buyer = await register(browser, "journey.buyer");
  const { page } = buyer;

  // Two mugs from one store, one soap from the other.
  await page.goto(`/products/${MUG.slug}`);
  await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
  await page.goto(`/products/${SOAP.slug}`);
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();

  // The cart groups the items by store, with a subtotal each and the grand total.
  await page.goto("/cart");
  await expect(page.getByRole("link", { name: /^Cart/ })).toContainText("3");
  await expect(page.getByText(mugStore)).toBeVisible();
  await expect(page.getByText(soapStore)).toBeVisible();
  await expect(page.getByText("₱500.00").first()).toBeVisible();
  await expect(page.getByText("₱620.00").first()).toBeVisible();

  await page.getByRole("link", { name: "Checkout" }).click();
  await expect(page).toHaveURL("/checkout");
  await page.getByLabel("Full name").fill("Maria Santos");
  await page.getByLabel("Address").fill("45 Osmeña Blvd., Brgy. Kalubihan, Cebu City");
  await page.getByLabel("Mobile number").fill("0918 765 4321");
  await page.getByRole("button", { name: "Pay with GCash" }).click();

  // The simulated GCash test payment.
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_/);
  await expect(page.getByText("Test payment. No real money is charged.")).toBeVisible();
  const orderNumber = (await page.getByText(/^Order JCB-/).textContent())!.replace("Order ", "").trim();
  await page.getByRole("button", { name: "Pay ₱620.00" }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Cart/ })).toContainText("0");

  // One paid order, one merchant order per store ready to ship, stock taken, a pending earning each.
  // ₱500 × 5% = ₱25 fee → ₱475; ₱120 × 5% = ₱6 fee → ₱114.
  const rows = await paymentState(orderNumber);
  expect(rows).toHaveLength(2);
  for (const row of rows) expect(row).toMatchObject({ status: "PAID", paid: true, merchant_order_status: "TO_SHIP" });
  expect(rows.map((r) => r.merchant_earning_centavos).sort((a, b) => a! - b!)).toEqual([11_400, 47_500]);
  expect(rows.map((r) => r.platform_fee_centavos).sort((a, b) => a! - b!)).toEqual([600, 2_500]);
  expect(await Promise.all([productStock(mugId), productStock(soapId)])).toEqual([3, 4]);
  const money = await orderMoney(orderNumber);
  expect(money.affiliate_code).toBeNull();
  expect([...money.earnings].sort((a, b) => a - b)).toEqual([11_400, 47_500]);
  expect(money.commissions).toEqual([]);

  // The customer's order shows both stores, each to ship.
  await page.goto(`/account/orders/${orderNumber}`);
  const mugRegion = page.getByRole("region", { name: mugStore });
  const soapRegion = page.getByRole("region", { name: soapStore });
  await expect(mugRegion.getByText("To ship")).toBeVisible();
  await expect(mugRegion.getByText("₱250.00 × 2")).toBeVisible();
  await expect(soapRegion.getByText("To ship")).toBeVisible();
  await expect(soapRegion.getByText(SOAP.name)).toBeVisible();
  await page.goto("/account/orders");
  await expect(page.getByRole("row", { name: new RegExp(orderNumber) }).getByText("Paid")).toBeVisible();

  // Each merchant sees only their own part of the order.
  for (const [merchant, own, other] of [
    [mugMerchant, MUG, SOAP],
    [soapMerchant, SOAP, MUG],
  ] as const) {
    await merchant.page.goto("/merchant/orders");
    await merchant.page
      .getByRole("link", { name: `View order ${orderNumber}` })
      .first()
      .click();
    await expect(merchant.page.getByRole("heading", { name: `Order ${orderNumber}` })).toBeVisible();
    await expect(merchant.page.getByText(own.name)).toBeVisible();
    await expect(merchant.page.getByText(other.name)).toHaveCount(0);
    await expect(merchant.page.getByRole("button", { name: "Mark as shipped" })).toBeVisible();
  }
});
