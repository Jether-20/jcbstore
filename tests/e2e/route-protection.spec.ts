import { expect, test, type Page } from "@playwright/test";
import { disconnect, setAffiliateStatus, setMerchantStatus, setRole } from "./helpers/db";

// US-04 Route protection. Each test registers its own account (unique email); roles and profiles
// are set straight in the database because their forms come in later stories.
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

async function fillLogin(page: Page, email: string) {
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeEnabled();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
}

test("no other site can show the pages in a frame (TS-12b)", async ({ request }) => {
  for (const path of ["/", "/login", "/api/search/suggest?q=mug"]) {
    const headers = (await request.get(path)).headers();
    expect(headers["content-security-policy"]).toBe("frame-ancestors 'self'");
    expect(headers["x-frame-options"]).toBe("SAMEORIGIN");
  }
});

test.describe("guests", () => {
  for (const path of ["/account", "/account/become-affiliate", "/merchant", "/affiliate/dashboard", "/admin"]) {
    test(`${path} sends a guest to login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(`/login?next=${encodeURIComponent(path)}`);
    });
  }

  test("public pages stay open", async ({ page }) => {
    for (const path of ["/", "/products", "/cart", "/login", "/register"]) {
      await page.goto(path);
      await expect(page).toHaveURL(path);
    }
  });

  test("logging in returns to the page that was asked for", async ({ page, context }) => {
    const email = await register(page, "back.again");
    await context.clearCookies();

    await page.goto("/account");
    await expect(page).toHaveURL("/login?next=%2Faccount");
    await fillLogin(page, email);
    await expect(page).toHaveURL("/account");
  });

  test("an outside next is ignored after login", async ({ page, context }) => {
    const email = await register(page, "no.escape");
    await context.clearCookies();

    await page.goto("/login?next=//evil.example");
    await fillLogin(page, email);
    await expect(page).toHaveURL("/");
  });

  test("a forged session cookie passes the proxy but not the server check", async ({ page, context }) => {
    await context.addCookies([{ name: "jcb.session_token", value: "forged.value", url: "http://localhost:3000" }]);
    await page.goto("/admin");
    await expect(page).toHaveURL("/login?next=%2Fadmin");
  });
});

test.describe("logged-in users", () => {
  test("login and register pages send a logged-in user on", async ({ page }) => {
    await register(page, "already.in");
    await page.goto("/login");
    await expect(page).toHaveURL("/");
    await page.goto("/register?next=/account");
    await expect(page).toHaveURL("/account");
  });

  test("a customer gets /account but not /admin, /merchant or /affiliate", async ({ page }) => {
    await register(page, "plain.customer");
    await page.goto("/account");
    await expect(page).toHaveURL("/account");

    await page.goto("/admin");
    await expect(page).toHaveURL("/");
    await page.goto("/merchant");
    await expect(page).toHaveURL("/account");
    await page.goto("/affiliate/dashboard");
    await expect(page).toHaveURL("/account");
  });

  test("admin access follows the role in the database at once", async ({ page }) => {
    const email = await register(page, "new.admin");
    try {
      await setRole(email, "ADMIN");
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    } finally {
      // Never leave a test account (known password) as ADMIN, even when the test fails.
      await setRole(email, "CUSTOMER");
    }
    await page.goto("/admin");
    await expect(page).toHaveURL("/");
  });

  test("only an approved merchant profile opens /merchant", async ({ page }) => {
    const email = await register(page, "shop.owner");
    for (const status of ["PENDING", "REJECTED"] as const) {
      await setMerchantStatus(email, status);
      await page.goto("/merchant");
      await expect(page).toHaveURL("/account");
    }

    await setMerchantStatus(email, "APPROVED");
    await page.goto("/merchant");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByText("E2E Store").first()).toBeVisible();

    // Suspension applies on the next request.
    await setMerchantStatus(email, "SUSPENDED");
    await page.goto("/merchant");
    await expect(page).toHaveURL("/account");
  });

  test("only an approved affiliate profile opens /affiliate", async ({ page }) => {
    const email = await register(page, "maybe.affiliate");
    await setAffiliateStatus(email, "PENDING");
    await page.goto("/affiliate/dashboard");
    await expect(page).toHaveURL("/account");

    await setAffiliateStatus(email, "APPROVED");
    await page.goto("/affiliate");
    await expect(page).toHaveURL("/affiliate/dashboard");
    await expect(page.getByRole("heading", { name: "Affiliate dashboard" })).toBeVisible();
    await page.goto("/account");
    await page.getByRole("link", { name: "Affiliate dashboard" }).click();
    await expect(page).toHaveURL("/affiliate/dashboard");

    await setAffiliateStatus(email, "SUSPENDED");
    await page.goto("/affiliate/dashboard");
    await expect(page).toHaveURL("/account");
  });
});
