import { expect, test, type Browser, type Page } from "@playwright/test";
import {
  createCategory,
  createProduct,
  deactivateProducts,
  disconnect,
  markDelivered,
  payoutsOf,
  setAffiliateCode,
  setAffiliateStatus,
  setMerchantStatus,
  setRole,
  storeName,
} from "./helpers/db";

// US-30 Merchants and affiliates request payouts; US-35 minimum payout (₱500 in the dev settings);
// US-31 an admin marks them paid; US-42 an admin cancels a stuck request.
// Each run makes its own merchant, affiliate and products, so their approved balances hold only this
// run's items. Ordering, paying, shipping and
// approving are covered in payment.spec.ts; here delivery is set in the database.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
// Fee 5%, commission 10%. ₱300: merchant ₱255, commission ₱30 (both below ₱500).
// ₱6,000: merchant ₱5,100, commission ₱600.
const SMALL = { name: `Zz ${RUN} Ensaymada`, slug: `${RUN}-ensaymada`, priceCentavos: 30_000, stock: 10 };
const BIG = { name: `Zz ${RUN} Cake Tray`, slug: `${RUN}-cake-tray`, priceCentavos: 600_000, stock: 10 };
type Product = typeof SMALL;

let merchant: { page: Page; email: string };
let affiliate: { page: Page; email: string; code: string };
let admin: { page: Page; email: string };
// The two orders of the first test; the US-31 test pays their payouts.
let small: string;
let big: string;

test.describe.configure({ timeout: 120_000, mode: "serial" });

async function register(browser: Browser, local: string): Promise<{ page: Page; email: string }> {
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
  merchant = await register(browser, "payout.merchant");
  await setMerchantStatus(merchant.email, "APPROVED");
  const categoryId = await createCategory(`Zz ${RUN} Bread`, `${RUN}-bread`);
  await createProduct(merchant.email, { ...SMALL, categoryId });
  await createProduct(merchant.email, { ...BIG, categoryId });

  const code = `ZZ${String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0")}`;
  affiliate = { ...(await register(browser, "payout.affiliate")), code };
  await setAffiliateStatus(affiliate.email, "APPROVED");
  await setAffiliateCode(affiliate.email, code);

  admin = await register(browser, "payout.admin");
  await setRole(admin.email, "ADMIN");
});

test.afterAll(async () => {
  if (admin) await setRole(admin.email, "CUSTOMER");
  for (const user of [merchant, affiliate, admin]) await user?.page.context().close();
  await deactivateProducts(RUN);
  await disconnect();
});

/** A customer buys `product` through the affiliate's link and pays. Returns the order number. */
async function referredPaidOrder(browser: Browser, product: Product): Promise<string> {
  const { page } = await register(browser, "payout.buyer");
  await page.goto(`/products/${product.slug}?ref=${affiliate.code.toLowerCase()}`);
  await expect(page).toHaveURL(`/products/${product.slug}`);
  await expect
    .poll(async () => (await page.context().cookies()).find((c) => c.name === "jcb_ref")?.value ?? "")
    .toMatch(new RegExp(`^${affiliate.code}\\.`));
  await page.getByRole("button", { name: "Add to cart" }).click();
  await expect(page.getByText(/Added to cart/)).toBeVisible();
  await page.goto("/checkout");
  await page.getByLabel("Full name").fill("Juan Dela Cruz");
  await page.getByLabel("Address").fill("123 Rizal St., Brgy. Lahug, Cebu City");
  await page.getByLabel("Mobile number").fill("0917 123 4567");
  await page.getByRole("button", { name: "Pay with GCash" }).click();
  await expect(page).toHaveURL(/\/checkout\/pay\/sim_/);
  const orderNumber = (await page.getByText(/^Order JCB-/).textContent())!.replace("Order ", "").trim();
  await page.getByRole("button", { name: /^Pay ₱/ }).click();
  await expect(page.getByRole("heading", { name: "Payment received!" })).toBeVisible();
  await page.context().close();
  return orderNumber;
}

const stat = (page: Page, label: string) =>
  page.locator("[data-slot=card]").filter({ has: page.getByText(label, { exact: true }) });

const REFUSED = "You already have a payout request waiting. You can request again after it is paid.";

/**
 * Requests the payout from two pages of the same payee, both opened before any request, and checks
 * that exactly one request is saved. `together` confirms on both pages at the same moment (the
 * partial unique index decides in the real database); otherwise `second` confirms after `page`'s
 * request went through (a stale page: its button still shows, and the server refuses it).
 */
async function requestPayout(page: Page, second: Page, path: string, amount: string, together: boolean) {
  const success = `Payout of ${amount} requested. We will send it to your GCash.`;
  await page.goto(path);
  await second.goto(path);
  await expect(page.getByRole("link", { name: "Payouts", exact: true })).toHaveAttribute("aria-current", "page");
  await expect(stat(page, "Approved balance")).toContainText(amount);
  await expect(stat(page, "Approved balance")).toContainText("2 approved items not yet requested");
  await expect(stat(page, "GCash number")).toContainText("09170000000");
  await expect(page.getByText("No payout requests yet.")).toBeVisible();

  await page.getByRole("button", { name: "Request payout" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: `Request a payout of ${amount}?` })).toBeVisible();
  await expect(dialog).toContainText("GCash 09170000000");
  const confirm = (p: Page) => p.getByRole("dialog").getByRole("button", { name: "Request payout" }).click();

  if (together) {
    await second.getByRole("button", { name: "Request payout" }).click();
    await Promise.all([confirm(page), confirm(second)]);
    const shown = async (text: string) => (await page.getByText(text).count()) + (await second.getByText(text).count());
    await expect.poll(async () => [await shown(success), await shown(REFUSED)]).toEqual([1, 1]);
  } else {
    await confirm(page);
    await expect(page.getByText(success)).toBeVisible();
    await second.getByRole("button", { name: "Request payout" }).click();
    await confirm(second);
    await expect(second.getByText(REFUSED)).toBeVisible();
  }

  // One open request at a time: the button is gone and a note says why.
  for (const p of [page, second]) {
    await p.reload();
    await expect(p.getByRole("button", { name: "Request payout" })).toHaveCount(0);
    await expect(p.getByText("Your payout request is waiting for an admin.")).toBeVisible();
    await expect(stat(p, "Approved balance")).toContainText("₱0.00");
    // Still one request, not two.
    await expect(p.locator("table tbody tr")).toHaveCount(1);
  }
  const row = page.locator("table tbody tr").filter({ hasText: amount });
  await expect(row).toContainText("Requested");
  await expect(row).toContainText("09170000000");
}

/** Past the return window, then the admin approves the order's earning and commission (US-29). */
async function deliverAndApprove(orderNumber: string) {
  // Delivered 8 days ago (past the 24-hour window), shipped 3 days before that (not a fast delivery).
  await markDelivered(orderNumber, 8, 72);
  await admin.page.goto("/admin/earnings");
  const escaped = orderNumber.replace(/[-]/g, "\\-");
  for (const kind of ["merchant earning", "commission"]) {
    const button = admin.page.getByRole("button", { name: new RegExp(`^Approve ${kind} of .+ for order ${escaped}$`) });
    await button.click();
    await expect(admin.page.getByText("Approved 1 item.").last()).toBeVisible();
    await expect(button).toHaveCount(0);
  }
}

/** Below the minimum: the button shows but is disabled, with how much more is needed (US-35). */
async function expectBelowMinimum(page: Page, path: string, balance: string, more: string) {
  await page.goto(path);
  await expect(stat(page, "Approved balance")).toContainText(balance);
  const button = page.getByRole("button", { name: "Request payout" });
  await expect(button).toBeDisabled();
  await expect(button).toHaveAccessibleDescription(`${more} more needed to reach the ₱500.00 minimum payout.`);
}

test("payouts open at the minimum; a merchant and an affiliate request their approved balance", async ({ browser }) => {
  small = await referredPaidOrder(browser, SMALL);

  // Nothing approved yet: no request button.
  await merchant.page.goto("/merchant/payouts");
  await expect(merchant.page.getByText(/^Nothing to request yet\./)).toBeVisible();
  await expect(merchant.page.getByRole("button", { name: "Request payout" })).toHaveCount(0);

  // ₱300 order approved: merchant ₱255, commission ₱30, both below the ₱500 minimum.
  await deliverAndApprove(small);
  await expectBelowMinimum(merchant.page, "/merchant/payouts", "₱255.00", "₱245.00");
  await expectBelowMinimum(affiliate.page, "/affiliate/payouts", "₱30.00", "₱470.00");

  // ₱6,000 order approved: merchant ₱255 + ₱5,100 = ₱5,355, commission ₱30 + ₱600 = ₱630.
  big = await referredPaidOrder(browser, BIG);
  await deliverAndApprove(big);

  // The merchant confirms on two tabs at once (a double submit); the affiliate from a stale tab.
  const merchantSecond = await merchant.page.context().newPage();
  await requestPayout(merchant.page, merchantSecond, "/merchant/payouts", "₱5,355.00", true);
  // Only the merchant earnings went into a payout so far, both into the same one.
  const merchantDone = { kind: "EARNING", status: "APPROVED", payout_status: "REQUESTED", payout_amount: 535_500 };
  const commissionWaiting = { kind: "COMMISSION", status: "APPROVED", payout_status: null, payout_amount: null };
  expect(await payoutsOf(small)).toEqual([commissionWaiting, merchantDone]);
  expect(await payoutsOf(big)).toEqual([commissionWaiting, merchantDone]);

  const affiliateSecond = await affiliate.page.context().newPage();
  await requestPayout(affiliate.page, affiliateSecond, "/affiliate/payouts", "₱630.00", false);
  const affiliateDone = { kind: "COMMISSION", status: "APPROVED", payout_status: "REQUESTED", payout_amount: 63_000 };
  expect(await payoutsOf(small)).toEqual([affiliateDone, merchantDone]);
  expect(await payoutsOf(big)).toEqual([affiliateDone, merchantDone]);

  // Each payee sees only their own request.
  await merchant.page.goto("/merchant/payouts");
  await expect(merchant.page.locator("table").getByText("₱630.00")).toHaveCount(0);
});

/** The admin's "Mark as paid" dialog for one payout; returns the dialog. */
async function openMarkPaid(page: Page, amount: string, payee: string) {
  await page.getByRole("button", { name: `Mark payout of ${amount} to ${payee} as paid` }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: `Mark ${amount} as paid?` })).toBeVisible();
  return dialog;
}

test("an admin checks, then marks payouts paid once; the payees see the reference (US-31)", async () => {
  const store = await storeName(merchant.email);
  // References are unique across all payouts, so each run uses its own: 13 digits, typed in groups.
  const ref = String(Date.now());
  const affiliateRef = `aff-${RUN}`;
  const stale = await admin.page.context().newPage();
  await admin.page.goto("/admin/payouts");
  await stale.goto("/admin/payouts");
  await expect(admin.page.getByRole("link", { name: "Payouts", exact: true })).toHaveAttribute("aria-current", "page");

  // A second admin tab opens the same dialog first: the check says ready there too.
  const staleDialog = await openMarkPaid(stale, "₱5,355.00", store);
  await expect(staleDialog.getByText("Ready to pay: send ₱5,355.00 to GCash 09170000000.")).toBeVisible();

  // The dialog checks the payout before the admin sends anything.
  let dialog = await openMarkPaid(admin.page, "₱5,355.00", store);
  await expect(dialog.getByText("Ready to pay: send ₱5,355.00 to GCash 09170000000.")).toBeVisible();

  // A reference that is too short stays in the dialog with a field error.
  await dialog.getByLabel("GCash reference number").fill("123");
  await dialog.getByRole("button", { name: "Mark as paid" }).click();
  await expect(dialog.getByText("Enter the GCash reference number: 6 to 30 letters, digits or dashes.")).toBeVisible();
  await expect(dialog.getByLabel("GCash reference number")).toHaveValue("123");

  // Spaces are dropped, as GCash shows the number in groups.
  await dialog.getByLabel("GCash reference number").fill(`${ref.slice(0, 4)} ${ref.slice(4, 7)} ${ref.slice(7)}`);
  await dialog.getByRole("button", { name: "Mark as paid" }).click();
  await expect(admin.page.getByText("Marked ₱5,355.00 as paid.")).toBeVisible();
  await expect(admin.page.getByRole("button", { name: `Mark payout of ₱5,355.00 to ${store} as paid` })).toHaveCount(0);
  const paidRow = admin.page.locator("section", { hasText: "Paid" }).locator("tbody tr").filter({ hasText: store });
  await expect(paidRow).toContainText(ref);
  await expect(paidRow).toContainText("₱5,355.00");

  // The tab opened before cannot pay it a second time; the refusal says what to do if money was sent.
  await staleDialog.getByLabel("GCash reference number").fill("9999999999999");
  await staleDialog.getByRole("button", { name: "Mark as paid" }).click();
  await expect(stale.getByText(/^This payout was already marked as paid\..*keep the GCash receipt/)).toBeVisible();
  // Opened now, the check itself says it is paid and shows no form.
  await stale.reload();
  await expect(stale.getByRole("button", { name: `Mark payout of ₱5,355.00 to ${store} as paid` })).toHaveCount(0);
  await stale.close();

  // Both merchant earnings are paid; the commissions are still only requested.
  const merchantPaid = { kind: "EARNING", status: "PAID", payout_status: "PAID", payout_amount: 535_500 };
  const affiliateWaiting = {
    kind: "COMMISSION",
    status: "APPROVED",
    payout_status: "REQUESTED",
    payout_amount: 63_000,
  };
  expect(await payoutsOf(small)).toEqual([affiliateWaiting, merchantPaid]);
  expect(await payoutsOf(big)).toEqual([affiliateWaiting, merchantPaid]);

  // The merchant sees it paid with the reference, and no longer has an open request.
  await merchant.page.goto("/merchant/payouts");
  const merchantRow = merchant.page.locator("table tbody tr").filter({ hasText: "₱5,355.00" });
  await expect(merchantRow).toContainText("Paid");
  await expect(merchantRow).toContainText(ref);
  await expect(merchant.page.getByText("Your payout request is waiting for an admin.")).toHaveCount(0);
  await expect(merchant.page.getByText(/^Nothing to request yet\./)).toBeVisible();

  // The affiliate's payout: the merchant's reference is refused, as one transfer pays one payout.
  dialog = await openMarkPaid(admin.page, "₱630.00", affiliate.code);
  await dialog.getByLabel("GCash reference number").fill(ref);
  await dialog.getByRole("button", { name: "Mark as paid" }).click();
  await expect(
    dialog.getByText("This reference is already saved on another payout or a refund. Check the GCash receipt."),
  ).toBeVisible();
  // Letters are saved uppercased.
  await dialog.getByLabel("GCash reference number").fill(affiliateRef);
  await dialog.getByRole("button", { name: "Mark as paid" }).click();
  await expect(admin.page.getByText("Marked ₱630.00 as paid.")).toBeVisible();
  expect((await payoutsOf(big)).map((r) => r.status)).toEqual(["PAID", "PAID"]);
  await affiliate.page.goto("/affiliate/payouts");
  const affiliateRow = affiliate.page.locator("table tbody tr").filter({ hasText: "₱630.00" });
  await expect(affiliateRow).toContainText("Paid");
  await expect(affiliateRow).toContainText(affiliateRef.toUpperCase());
});

test("an admin cancels a stuck request; its items go back to the balance (US-42)", async ({ browser }) => {
  const store = await storeName(merchant.email);
  // A new ₱6,000 order: the merchant's ₱5,100 earning is approved, then requested.
  const order = await referredPaidOrder(browser, BIG);
  await deliverAndApprove(order);
  await merchant.page.goto("/merchant/payouts");
  await merchant.page.getByRole("button", { name: "Request payout" }).click();
  await merchant.page.getByRole("dialog").getByRole("button", { name: "Request payout" }).click();
  await expect(merchant.page.getByText("Payout of ₱5,100.00 requested. We will send it to your GCash.")).toBeVisible();

  await admin.page.goto("/admin/payouts");
  await admin.page.getByRole("button", { name: `Cancel payout request of ₱5,100.00 from ${store}` }).click();
  const dialog = admin.page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Cancel the ₱5,100.00 payout request?" })).toBeVisible();
  // The reason is required; a short one stays in the dialog with a field error.
  await dialog.getByLabel("Reason").fill("no");
  await dialog.getByRole("button", { name: "Cancel request" }).click();
  await expect(dialog.getByText("Say why, in 5 to 200 characters, without < or >.")).toBeVisible();
  const reason = `GCash number does not match the account holder (${RUN}).`;
  await dialog.getByLabel("Reason").fill(reason);
  await dialog.getByRole("button", { name: "Cancel request" }).click();
  await expect(admin.page.getByText("Cancelled the ₱5,100.00 payout request.")).toBeVisible();
  await expect(
    admin.page.getByRole("button", { name: `Cancel payout request of ₱5,100.00 from ${store}` }),
  ).toHaveCount(0);
  const cancelled = admin.page.locator("section", { hasText: "Cancelled" }).locator("li").filter({ hasText: reason });
  await expect(cancelled).toContainText("₱5,100.00");

  // The earning is approved again with no payout; the merchant sees the reason and can ask again.
  expect((await payoutsOf(order)).find((r) => r.kind === "EARNING")).toEqual({
    kind: "EARNING",
    status: "APPROVED",
    payout_status: null,
    payout_amount: null,
  });
  await merchant.page.goto("/merchant/payouts");
  const row = merchant.page.locator("table tbody tr").filter({ hasText: reason });
  await expect(row).toContainText("Cancelled");
  await expect(row).toContainText("₱5,100.00");
  await expect(stat(merchant.page, "Approved balance")).toContainText("₱5,100.00");
  await expect(merchant.page.getByRole("button", { name: "Request payout" })).toBeEnabled();
});

test("a suspended merchant or affiliate cannot open the payouts pages", async ({ browser }) => {
  const { page, email } = await register(browser, "payout.suspended");
  await setMerchantStatus(email, "SUSPENDED");
  await setAffiliateStatus(email, "SUSPENDED");
  await page.goto("/merchant/payouts");
  await expect(page).not.toHaveURL(/\/merchant\/payouts/);
  await page.goto("/affiliate/payouts");
  await expect(page).not.toHaveURL(/\/affiliate\/payouts/);
  await page.context().close();
});

test("a customer cannot open the payouts pages", async ({ browser }) => {
  const { page } = await register(browser, "payout.customer");
  await page.goto("/admin/payouts");
  await expect(page).not.toHaveURL(/\/admin\/payouts/);
  await page.goto("/merchant/payouts");
  await expect(page).not.toHaveURL(/\/merchant\/payouts/);
  await page.goto("/affiliate/payouts");
  await expect(page).not.toHaveURL(/\/affiliate\/payouts/);
  await page.context().close();
});
