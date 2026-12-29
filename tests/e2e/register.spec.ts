import { expect, test, type Page } from "@playwright/test";

// US-01 Register. Runs against whatever DATABASE_URL the dev server uses; each run creates
// accounts with a unique e2e+<timestamp> email, so no cleanup is needed between runs.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;

// One IP may create 5 accounts an hour (TS-09), so each test comes from its own.
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function fillRegister(page: Page, email: string, password: string, confirm = password, path = "/register") {
  await page.goto(path);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByLabel("Confirm password").fill(confirm);
  await page.getByRole("button", { name: "Create account" }).click();
}

test("form has only email, password and confirm password", async ({ page }) => {
  await page.goto("/register");
  // The register form only: the header has its own search form (US-11).
  const form = page.locator("form").filter({ has: page.getByRole("button", { name: "Create account" }) });
  const inputs = form.locator("input:not([type=hidden])");
  await expect(inputs).toHaveCount(3);
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toBeVisible();
  await expect(page.getByLabel("Confirm password")).toBeVisible();
});

test("the eye button shows and hides each password on its own", async ({ page }) => {
  await page.goto("/register");
  const password = page.getByLabel("Password", { exact: true });
  const confirm = page.getByLabel("Confirm password");
  await password.fill("secret123");
  await page.getByRole("button", { name: "Show password", exact: true }).click();
  await expect(password).toHaveAttribute("type", "text");
  await expect(password).toHaveValue("secret123");
  await expect(confirm).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Hide password", exact: true }).click();
  await expect(password).toHaveAttribute("type", "password");
  await page.getByRole("button", { name: "Show password confirmation" }).click();
  await expect(confirm).toHaveAttribute("type", "text");
});

test("registers, names the user from the email and logs them in", async ({ page }) => {
  await fillRegister(page, unique("john.doe"), "secret123");

  await expect(page).toHaveURL("/");
  // Header account menu shows the suggested name.
  await expect(page.getByRole("button", { name: "Account menu for John Doe", exact: true })).toBeVisible();
  // New accounts are CUSTOMER (FR-AUTH-05): no admin link, and /admin sends them home.
  await expect(page.getByRole("link", { name: "Admin" })).toHaveCount(0);
  await page.goto("/admin");
  await expect(page).toHaveURL("/");

  // Logged-in users are sent away from /register.
  await page.goto("/register");
  await expect(page).toHaveURL("/");
});

test("an email without a separator becomes the first name only", async ({ page }) => {
  await fillRegister(page, unique("johndoe"), "secret123");
  await expect(page.getByRole("button", { name: "Account menu for Johndoe", exact: true })).toBeVisible();
});

test("password under 8 characters shows an error", async ({ page }) => {
  await fillRegister(page, unique("short"), "1234567");
  await expect(page.getByText("Password must be at least 8 characters.")).toBeVisible();
  await expect(page.getByLabel("Password", { exact: true })).toHaveAttribute("aria-invalid", "true");
  await expect(page).toHaveURL(/\/register/);
});

test("confirm password must match", async ({ page }) => {
  await fillRegister(page, unique("mismatch"), "secret123", "secret124");
  await expect(page.getByText("Passwords do not match.")).toBeVisible();
});

test("duplicate email shows an error, ignoring case and spaces", async ({ page, browser }) => {
  const email = unique("dupe");
  await fillRegister(page, email, "secret123");
  await expect(page).toHaveURL("/");

  // Fresh, logged-out context for the second attempt.
  const other = await browser.newPage();
  await fillRegister(other, `  ${email.toUpperCase()}  `, "secret123");
  await expect(other.getByText("An account with this email already exists.")).toBeVisible();
  // The typed email is kept after the error.
  await expect(other.getByLabel("Email")).toHaveValue(email.toUpperCase());
  await other.close();
});

test("one network can create 5 accounts an hour, not a sixth", async ({ browser }) => {
  test.setTimeout(120_000);
  const extraHTTPHeaders = { "x-forwarded-for": randomIp() };
  for (let i = 1; i <= 6; i++) {
    const context = await browser.newContext({ extraHTTPHeaders });
    const page = await context.newPage();
    await fillRegister(page, unique(`limit${i}`), "secret123");
    if (i <= 5) await expect(page).toHaveURL("/");
    else await expect(page.getByText(/^Too many new accounts from your network\./)).toBeVisible();
    await context.close();
  }
});

test("an off-site next value is ignored after registering", async ({ page }) => {
  await fillRegister(page, unique("redirect"), "secret123", "secret123", "/register?next=/%5Cevil.com");
  await expect(page).toHaveURL("/");
});
