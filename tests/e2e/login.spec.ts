import { expect, test, type Page } from "@playwright/test";

// US-02 Log in and log out. Each test registers its own account (unique email), so nothing depends
// on seed data. Each test also sends its own fake client IP: locally the Next.js dev server keeps a
// client-sent x-forwarded-for (Vercel replaces it), so reruns never hit the 10-per-IP login lock.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

const accountMenu = (page: Page, name: string) =>
  page.getByRole("button", { name: `Account menu for ${name}`, exact: true });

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

async function logout(page: Page, name: string) {
  await accountMenu(page, name).click();
  await page.getByRole("menuitem", { name: "Log out" }).click();
  await expect(page).toHaveURL("/");
  await expect(page.getByRole("link", { name: "Log in" })).toBeVisible();
}

async function login(page: Page, email: string, password = PASSWORD, path = "/login") {
  if (path) await page.goto(path);
  // The button reads "Logging in…" while the previous attempt runs. React resets the form when it
  // ends, which would wipe anything typed before that.
  await expect(page.getByRole("button", { name: "Log in", exact: true })).toBeEnabled();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  // Wait for the server action to answer, so repeated attempts with the same message are counted.
  await Promise.all([
    page.waitForResponse((res) => res.request().method() === "POST" && new URL(res.url()).pathname === "/login"),
    page.getByRole("button", { name: "Log in" }).click(),
  ]);
}

test("logs in, shows the account menu, and logs out to home", async ({ page }) => {
  const email = await register(page, "jane.cruz");
  await logout(page, "Jane Cruz");

  await login(page, email);
  await expect(page).toHaveURL("/");
  await accountMenu(page, "Jane Cruz").click();
  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "My account" })).toBeVisible();
  await page.keyboard.press("Escape");

  // Log out from a protected page: back home, and /account needs login again.
  await page.goto("/account");
  await logout(page, "Jane Cruz");
  await page.goto("/account");
  await expect(page).toHaveURL("/login?next=%2Faccount");
});

test("wrong password and unknown email show the same message and keep the email", async ({ page }) => {
  const email = await register(page, "wrong.pass");
  await logout(page, "Wrong Pass");

  await login(page, email, "not-my-password");
  const alert = page.locator("#login-error");
  await expect(alert).toHaveText("Incorrect email or password.");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByLabel("Email")).toHaveValue(email);
  await expect(page.getByLabel("Password", { exact: true })).toHaveValue("");

  await login(page, unique("nobody"), PASSWORD);
  await expect(alert).toHaveText("Incorrect email or password.");
});

test("returns to the protected page that asked for login", async ({ page }) => {
  const email = await register(page, "back.to");
  await logout(page, "Back To");

  await page.goto("/account");
  await expect(page).toHaveURL("/login?next=%2Faccount");
  await login(page, email, PASSWORD, "");
  await expect(page).toHaveURL("/account");
});

test("the header Log in link returns to the current page", async ({ page }) => {
  const email = await register(page, "header.link");
  await logout(page, "Header Link");

  await page.goto("/products?page=1");
  // The first HTML can hold the plain /login link (Suspense fallback) until the real one replaces it.
  const link = page.getByRole("link", { name: "Log in" });
  await expect(link).toHaveAttribute("href", "/login?next=%2Fproducts%3Fpage%3D1");
  await link.click();
  await expect(page).toHaveURL("/login?next=%2Fproducts%3Fpage%3D1");
  await login(page, email, PASSWORD, "");
  await expect(page).toHaveURL("/products?page=1");
});

test("a logged-in user visiting /login is sent away", async ({ page }) => {
  await register(page, "already.in");
  await page.goto("/login");
  await expect(page).toHaveURL("/");
  await page.goto("/login?next=/account");
  await expect(page).toHaveURL("/account");
});

test("an off-site next value is ignored after login", async ({ page }) => {
  const email = await register(page, "off.site");
  await logout(page, "Off Site");
  await login(page, email, PASSWORD, "/login?next=/%5Cevil.com");
  await expect(page).toHaveURL("/");
});

test("3 wrong passwords lock the account for 15 minutes, even with the right password", async ({ page }) => {
  const email = await register(page, "locked.out");
  await logout(page, "Locked Out");

  await page.goto("/login");
  for (let i = 0; i < 3; i++) {
    await login(page, email, `wrong-${i}`, "");
    await expect(page.locator("#login-error")).toHaveText("Incorrect email or password.");
  }
  await login(page, email, PASSWORD, "");
  await expect(page.locator("#login-error")).toHaveText("Too many failed attempts. Please try again in 15 minutes.");
  await expect(page).toHaveURL(/\/login/);
});

test("remember me keeps the session cookie after the browser closes; unchecked does not", async ({ page }) => {
  const email = await register(page, "remember.me");
  await logout(page, "Remember Me");

  const sessionCookie = async () =>
    (await page.context().cookies()).find((c) => c.name.endsWith("session_token") && !c.name.includes("dont"));

  await login(page, email);
  await expect(page).toHaveURL("/");
  expect((await sessionCookie())?.expires).toBe(-1); // browser-session cookie
  await logout(page, "Remember Me");

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Remember me").check();
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page).toHaveURL("/");
  const days = (((await sessionCookie())?.expires ?? 0) * 1000 - Date.now()) / 86_400_000;
  expect(days).toBeGreaterThan(13);
});

test("forgot password shows a coming soon page", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("link", { name: "Forgot password?" }).click();
  await expect(page).toHaveURL("/forgot-password");
  await expect(page.getByText("Coming soon")).toBeVisible();
  await page.getByRole("link", { name: "Back to log in" }).click();
  await expect(page).toHaveURL("/login");
});

test("there is no auth API, so the login lock and the sign-up limit cannot be skipped (TS-09)", async ({ request }) => {
  expect((await request.get("/api/auth/get-session")).status()).toBe(404);
  const data = { name: "x", email: unique("api.signup"), password: PASSWORD };
  for (const path of ["sign-in/email", "sign-up/email", "change-password", "update-user"]) {
    // Next.js answers a POST to an unknown path with its not-found page, not always with a 404.
    const res = await request.post(`/api/auth/${path}`, { data });
    expect(res.headers()["content-type"] ?? "", path).not.toContain("json");
    expect(res.headers()["set-cookie"] ?? "", path).not.toContain("session");
  }
});
