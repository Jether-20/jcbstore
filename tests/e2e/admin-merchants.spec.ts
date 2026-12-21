import { expect, test, type Browser, type Page } from "@playwright/test";
import { disconnect, setMerchantStatus, setRole } from "./helpers/db";

// US-07 Admin reviews merchant applications. The admin and the applicant each have their own
// browser context and freshly registered account; store names carry a per-run tag.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `Zz${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;

const admins: string[] = [];

// Several accounts and browser contexts per test: allow more than the default 30 s.
test.describe.configure({ timeout: 60_000 });

test.afterAll(async () => {
  // Never leave a test account (known password) as ADMIN, even when a test fails.
  for (const email of admins) await setRole(email, "CUSTOMER");
  await disconnect();
});

async function newUser(browser: Browser, local: string): Promise<{ page: Page; email: string }> {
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

async function newAdmin(browser: Browser) {
  const admin = await newUser(browser, "reviewer");
  admins.push(admin.email);
  await setRole(admin.email, "ADMIN");
  return admin;
}

async function apply(page: Page, storeName: string) {
  await page.goto("/account/become-merchant");
  await page.getByLabel("Store name").fill(storeName);
  await page.getByLabel("Store description").fill("Handmade rattan bags woven in Bohol.");
  await page.getByLabel("Contact number", { exact: true }).fill("0917 555 0101");
  await page.getByLabel("GCash payout number").fill("0918 555 0202");
  await page.getByRole("button", { name: "Send application" }).click();
  await expect(page.getByText("Pending review")).toBeVisible();
}

/** Open the "⋯" menu of a store's row and pick an action. */
async function rowAction(page: Page, storeName: string, action: string) {
  await page
    .getByRole("button", { name: `Actions for ${storeName}` })
    .first()
    .click();
  await page.getByRole("menuitem", { name: action }).click();
}

test("an admin approves a new application and the applicant can open /merchant", async ({ browser }) => {
  const storeName = `${RUN} Habi Bags`;
  const applicant = await newUser(browser, "habi.owner");
  await apply(applicant.page, storeName);

  const { page } = await newAdmin(browser);
  await page.goto("/admin");
  await page
    .getByRole("navigation", { name: "Admin" })
    .getByRole("link", { name: /Merchants/ })
    .click();
  await expect(page).toHaveURL("/admin/merchants");
  await expect(page.getByRole("link", { name: /Pending \d+/ })).toHaveAttribute("aria-current", "page");

  // Details: admins may see the GCash number.
  await page.getByRole("link", { name: storeName }).first().click();
  await expect(page.getByRole("heading", { name: storeName })).toBeVisible();
  await expect(page.getByText("0918 555 0202")).toBeVisible();
  await expect(page.getByText(applicant.email, { exact: false })).toBeVisible();

  await page.getByRole("button", { name: "Approve" }).click();
  const dialog = page.getByRole("dialog", { name: "Approve this merchant?" });
  await dialog.getByRole("button", { name: "Approve" }).click();
  await expect(page.getByText("Merchant approved.")).toBeVisible();
  await expect(page.getByText("Last decision")).toBeVisible();
  // Now approved: the only action left is Suspend.
  await expect(page.getByRole("button", { name: "Suspend" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Approve" })).toHaveCount(0);

  // Access follows the profile at once; no new login needed.
  await applicant.page.goto("/merchant");
  await expect(applicant.page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
});

test("a rejected applicant sees the reason, applies again, and is back under Pending", async ({ browser }) => {
  const storeName = `${RUN} Kakanin`;
  const applicant = await newUser(browser, "kakanin.owner");
  await apply(applicant.page, storeName);

  const { page } = await newAdmin(browser);
  await page.goto("/admin/merchants?status=pending");
  await rowAction(page, storeName, "Reject");
  const dialog = page.getByRole("dialog", { name: "Reject this application?" });
  await dialog.getByRole("button", { name: "Reject" }).click();
  await expect(dialog.getByText("Enter a reason.")).toBeVisible();
  await dialog.getByLabel("Reason").fill("Please describe what you sell in more detail.");
  await dialog.getByRole("button", { name: "Reject" }).click();
  await expect(page.getByText("Application rejected.")).toBeVisible();
  await expect(page.getByRole("link", { name: storeName })).toHaveCount(0);

  await applicant.page.goto("/account/become-merchant");
  await expect(applicant.page.getByText("Reason: Please describe what you sell in more detail.")).toBeVisible();
  await applicant.page.getByLabel("Store description").fill("Bibingka, puto and kutsinta made fresh every dawn.");
  await applicant.page.getByRole("button", { name: "Send application again" }).click();
  await expect(applicant.page.getByText("Pending review")).toBeVisible();

  await page.goto("/admin/merchants?status=pending");
  await expect(page.getByRole("link", { name: storeName }).first()).toBeVisible();
});

test("an admin suspends a merchant with a reason, then reactivates them", async ({ browser }) => {
  const merchant = await newUser(browser, "suspend.me");
  await setMerchantStatus(merchant.email, "APPROVED");
  const storeName = `E2E Store`;

  const { page } = await newAdmin(browser);
  const profileId = await (async () => {
    await page.goto("/admin/merchants?status=approved");
    const link = page.getByRole("row", { name: new RegExp(merchant.email.replace(/[.+]/g, "\\$&")) }).getByRole("link");
    const href = await link.getAttribute("href");
    return href!.split("/").pop()!;
  })();

  await page.goto(`/admin/merchants/${profileId}`);
  await page.getByRole("button", { name: "Suspend" }).click();
  const dialog = page.getByRole("dialog", { name: "Suspend this merchant?" });
  await dialog.getByLabel("Reason").fill("Several buyers reported missing orders.");
  await dialog.getByRole("button", { name: "Suspend" }).click();
  await expect(page.getByText("Merchant suspended.")).toBeVisible();
  await expect(page.getByText("Suspension reason")).toBeVisible();

  await merchant.page.goto("/merchant");
  await expect(merchant.page).toHaveURL("/account");
  await merchant.page.goto("/account/become-merchant");
  await expect(merchant.page.getByText("Reason: Several buyers reported missing orders.")).toBeVisible();

  await page.getByRole("button", { name: "Reactivate" }).click();
  await page
    .getByRole("dialog", { name: "Reactivate this merchant?" })
    .getByRole("button", { name: "Reactivate" })
    .click();
  await expect(page.getByText("Merchant reactivated.")).toBeVisible();
  await merchant.page.goto("/merchant");
  await expect(merchant.page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  await expect(merchant.page.getByText(storeName).first()).toBeVisible();
});

test("a second admin acting on an old page is told the first admin already decided", async ({ browser }) => {
  const storeName = `${RUN} Two Admins`;
  const applicant = await newUser(browser, "two.admins");
  await apply(applicant.page, storeName);

  const first = await newAdmin(browser);
  const second = await newAdmin(browser);
  for (const { page } of [first, second]) await page.goto("/admin/merchants?status=pending");

  await rowAction(first.page, storeName, "Approve");
  await first.page.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
  await expect(first.page.getByText("Merchant approved.")).toBeVisible();

  await rowAction(second.page, storeName, "Reject");
  const dialog = second.page.getByRole("dialog");
  await dialog.getByLabel("Reason").fill("This store name looks copied.");
  await dialog.getByRole("button", { name: "Reject" }).click();
  // The second admin's page now shows the current state, and a toast says why nothing changed.
  await expect(
    second.page.getByText("This merchant is already approved. Another admin may have handled it."),
  ).toBeVisible();
  await expect(second.page.getByRole("dialog")).toHaveCount(0);

  await applicant.page.goto("/account/become-merchant");
  await expect(applicant.page.getByText("Approved", { exact: true })).toBeVisible();
});

test("customers and guests cannot open the merchants pages", async ({ browser }) => {
  const customer = await newUser(browser, "nosy.customer");
  await customer.page.goto("/admin/merchants");
  await expect(customer.page).toHaveURL("/");

  const guest = await (await browser.newContext()).newPage();
  await guest.goto("/admin/merchants?status=approved");
  await expect(guest).toHaveURL("/login?next=%2Fadmin%2Fmerchants%3Fstatus%3Dapproved");
});

test("filters fall back to Pending, and the list works on a phone", async ({ browser }) => {
  const { page } = await newAdmin(browser);
  await page.goto("/admin/merchants?status=nonsense");
  await expect(page.getByRole("link", { name: /Pending \d+/ })).toHaveAttribute("aria-current", "page");
  await page.getByRole("link", { name: /Suspended \d+/ }).click();
  await expect(page).toHaveURL("/admin/merchants?status=suspended");

  await page.setViewportSize({ width: 375, height: 800 });
  await expect(page.getByRole("table")).toBeHidden();
  await page.getByRole("button", { name: "Admin menu" }).click();
  await expect(page.getByRole("dialog").getByRole("link", { name: /Merchants/ })).toBeVisible();
});
