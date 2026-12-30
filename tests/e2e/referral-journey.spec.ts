import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProducts,
  disconnect,
  orderMoney,
  setAffiliateCode,
  setAffiliateStatus,
  setMerchantStatus,
  setRole,
} from "./helpers/db";
import { hydrated } from "./helpers/hydration";

// TS-08 (NFR-MAINT-04) The whole referral: a customer applies as an affiliate, an admin approves
// them, and a guest who opens their link, registers and buys earns them a commission. payment.spec.ts
// covers what comes after (approval, payout) and the refusals (own link, suspended affiliate), with
// affiliates made in the database; here everything goes through the pages.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
const MUG = { name: `Zz ${RUN} Clay Mug`, slug: `${RUN}-clay-mug`, priceCentavos: 25_000, stock: 9 };
const SOAP = { name: `Zz ${RUN} Goat Milk Soap`, slug: `${RUN}-goat-milk-soap`, priceCentavos: 12_000, stock: 9 };

type User = { page: Page; email: string };

test.describe.configure({ timeout: 180_000, mode: "serial" });

/** A logged-out visitor with their own IP. */
async function visitor(browser: Browser): Promise<Page> {
  const context = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": randomIp() } });
  return context.newPage();
}

async function registerOn(page: Page, local: string): Promise<User> {
  const email = unique(local);
  await page.goto("/register");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  return { page, email };
}

const register = async (browser: Browser, local: string) => registerOn(await visitor(browser), local);

test.beforeAll(async ({ browser }) => {
  // Two stores, so one referred order holds two merchant orders.
  const merchants = await Promise.all([register(browser, "refer.mugs"), register(browser, "refer.soaps")]);
  await Promise.all(merchants.map((m) => setMerchantStatus(m.email, "APPROVED")));
  const categoryId = await createCategory(`Zz ${RUN} Home`, `${RUN}-home`);
  await createProduct(merchants[0].email, { ...MUG, categoryId });
  await createProduct(merchants[1].email, { ...SOAP, categoryId });
  await Promise.all(merchants.map((m) => m.page.context().close()));
});

test.afterAll(async () => {
  await deactivateProducts(RUN);
  await disconnect();
});

/** Opens a referral link and waits until the server has answered the click. */
async function openLink(page: Page, path: string) {
  const click = page.waitForResponse((r) => r.url().endsWith("/api/referrals/click"));
  await page.goto(path);
  expect((await click).status()).toBe(204);
  // The code leaves the address bar, so a reload or a copied address is not another click.
  await expect(page).not.toHaveURL(/ref=/);
}

/** The code the browser would send at checkout, or "" with no referral. */
async function savedCode(page: Page): Promise<string> {
  const cookie = (await page.context().cookies()).find((c) => c.name === "jcb_ref");
  return cookie?.value.split(".")[0] ?? "";
}

async function addToCart(page: Page, qty = 1) {
  await hydrated(page.getByRole("button", { name: "Add to cart" }));
  for (let i = 1; i < qty; i++) await page.getByRole("button", { name: "Increase quantity" }).click();
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
}

/** Checks out the cart and pays `total` with the simulated GCash. Returns the order number. */
async function buy(page: Page, total: string): Promise<string> {
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Maria Santos");
  await page.getByLabel("Address").fill("45 Osmeña Blvd., Brgy. Kalubihan, Cebu City");
  await page.getByLabel("Mobile number").fill("0918 765 4321");
  await page.getByRole("button", { name: "Pay with GCash" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_/);
  const orderNumber = (await page.getByText(/^Order JCB-/).textContent())!.replace("Order ", "").trim();
  await page.getByRole("button", { name: `Pay ${total}` }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  return orderNumber;
}

const stat = (page: Page, label: string) =>
  page.locator("[data-slot=card]").filter({ has: page.getByText(label, { exact: true }) });

/** An admin opens the application from the Pending list and approves it. */
async function approveAsAdmin(browser: Browser, applicantEmail: string) {
  const { page, email } = await register(browser, "refer.admin");
  await setRole(email, "ADMIN");
  try {
    await page.goto("/admin/affiliates");
    await page.getByRole("row").filter({ hasText: applicantEmail }).getByRole("link").click();
    await expect(page).toHaveURL(/\/admin\/affiliates\/[0-9a-f-]{36}$/);
    const approve = page.getByRole("button", { name: "Approve" });
    await hydrated(approve);
    await approve.click();
    const dialog = page.getByRole("dialog", { name: "Approve this affiliate?" });
    await dialog.getByRole("button", { name: "Approve" }).click();
    await expect(page.getByText("Affiliate approved.")).toBeVisible();
  } finally {
    await setRole(email, "CUSTOMER");
    await page.context().close();
  }
}

test("an approved affiliate shares a link; a guest opens it, registers and buys, and both sales earn", async ({
  browser,
}) => {
  // Ana applies and waits for an admin.
  const ana = await register(browser, "ana.reyes");
  await ana.page.goto("/account/become-affiliate");
  const rules = ana.page.getByRole("checkbox", { name: /I accept the program rules/ });
  await hydrated(rules);
  await ana.page
    .getByLabel("How will you promote JCBSTORE?")
    .fill("I will share products on my Facebook page and in my videos.");
  await ana.page.getByLabel("GCash payout number").fill("0917 555 0303");
  await rules.click();
  await ana.page.getByRole("button", { name: "Send application" }).click();
  await expect(ana.page.getByText("Pending review")).toBeVisible();

  await approveAsAdmin(browser, ana.email);

  // The approval gave her a code made from her name, in her store link and her product links.
  await ana.page.goto("/affiliate/links");
  const storeLink = new URL(await ana.page.getByLabel("Your store link").inputValue());
  const code = storeLink.searchParams.get("ref")!;
  expect(code).toMatch(/^ANA\d{2,}$/);
  await ana.page.goto(`/products/${MUG.slug}`);
  await expect(ana.page.getByRole("heading", { name: "Earn ₱25.00 per sale" })).toBeVisible();
  const productLink = new URL(await ana.page.getByLabel("Your link for this product").inputValue());
  expect(productLink.pathname + productLink.search).toBe(`/products/${MUG.slug}?ref=${code}`);

  // A guest opens the product link, and later that day the store link: one visitor, one click.
  const guest = await visitor(browser);
  await openLink(guest, productLink.pathname + productLink.search);
  expect(await savedCode(guest)).toBe(code);
  await addToCart(guest, 2);
  await openLink(guest, storeLink.pathname + storeLink.search);

  // The referral stays with them when they register, and covers every store in the order.
  await registerOn(guest, "refer.buyer");
  await guest.goto(`/products/${SOAP.slug}`);
  await addToCart(guest);
  const orderNumber = await buy(guest, "₱620.00");

  // Mugs ₱500: fee ₱25, commission ₱50, merchant ₱425. Soap ₱120: fee ₱6, commission ₱12, merchant ₱102.
  const money = await orderMoney(orderNumber);
  expect(money.affiliate_code).toBe(code);
  expect([...money.earnings].sort((a, b) => a - b)).toEqual([10_200, 42_500]);
  expect([...money.commissions].sort((a, b) => a - b)).toEqual([1_200, 5_000]);

  await ana.page.goto("/affiliate/dashboard");
  await expect(stat(ana.page, "Clicks")).toContainText("1");
  await expect(stat(ana.page, "Referred orders")).toContainText("1");
  await expect(stat(ana.page, "Conversion rate")).toContainText("100%");
  await expect(stat(ana.page, "Pending")).toContainText("₱62.00");

  // Her full list: one pending commission per store.
  await ana.page.getByRole("link", { name: "See all" }).click();
  await expect(ana.page).toHaveURL("/affiliate/commissions");
  for (const [product, amount] of [
    [MUG.name, "₱50.00"],
    [SOAP.name, "₱12.00"],
  ]) {
    const row = ana.page.getByRole("row", { name: new RegExp(product) });
    await expect(row).toContainText(amount);
    await expect(row).toContainText("Pending");
  }
});

test("the last valid link wins; unknown and unapproved codes change nothing", async ({ browser }) => {
  const affiliate = async (local: string, status: "APPROVED" | "PENDING") => {
    const user = await register(browser, local);
    const code = `ZZ${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
    await setAffiliateStatus(user.email, status);
    await setAffiliateCode(user.email, code);
    return { ...user, code };
  };
  const [first, last, pending] = await Promise.all([
    affiliate("refer.first", "APPROVED"),
    affiliate("refer.last", "APPROVED"),
    affiliate("refer.pending", "PENDING"),
  ]);

  const { page } = await register(browser, "refer.buyer2");
  const path = `/products/${SOAP.slug}`;
  await openLink(page, `${path}?ref=${first.code}`);
  expect(await savedCode(page)).toBe(first.code);
  await openLink(page, `${path}?ref=${last.code}`);
  expect(await savedCode(page)).toBe(last.code);
  // A code nobody has, then one whose affiliate is not approved.
  for (const code of ["ZQXJ99", pending.code]) {
    await openLink(page, `${path}?ref=${code}`);
    expect(await savedCode(page)).toBe(last.code);
  }

  await addToCart(page);
  const orderNumber = await buy(page, "₱120.00");
  expect(await orderMoney(orderNumber)).toEqual({
    affiliate_code: last.code,
    earnings: [10_200],
    commissions: [1_200],
  });

  // The first affiliate keeps the click but gets no order.
  await first.page.goto("/affiliate/dashboard");
  await expect(stat(first.page, "Clicks")).toContainText("1");
  await expect(stat(first.page, "Referred orders")).toContainText("0");
  await expect(first.page.getByText("No commissions yet. Share your link to start earning.")).toBeVisible();
});
