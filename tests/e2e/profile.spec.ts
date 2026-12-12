import { expect, test, type Page } from "@playwright/test";

// US-03 Edit my name and US-03a personal information. Each test registers its own account (unique email).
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

async function save(page: Page, firstName: string, lastName: string) {
  await page.getByLabel("First name").fill(firstName);
  await page.getByLabel("Last name").fill(lastName);
  await page.getByRole("button", { name: "Save" }).click();
}

test("a guest is sent to login and comes back to the profile page", async ({ page, context }) => {
  const email = await register(page, "come.back");
  await context.clearCookies();

  await page.goto("/account/profile");
  await expect(page).toHaveURL("/login?next=%2Faccount%2Fprofile");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/account/profile");
});

test("shows the email read-only and the suggested names, then saves a new name", async ({ page }) => {
  const email = await register(page, "juan.cruz");

  await accountMenu(page, "Juan Cruz").click();
  await page.getByRole("menuitem", { name: "Profile" }).click();
  await expect(page).toHaveURL("/account/profile");

  await expect(page.getByText(email)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Email" })).toHaveCount(0);
  await expect(page.getByLabel("First name")).toHaveValue("Juan");
  await expect(page.getByLabel("Last name")).toHaveValue("Cruz");

  await save(page, "  Ma. José ", "Dela Cruz-O'Brien");
  await expect(page.getByText("Profile updated.")).toBeVisible();
  // The header shows the new name at once, without a reload.
  await expect(accountMenu(page, "Ma. José Dela Cruz-O'Brien")).toBeVisible();
  await expect(page.getByLabel("First name")).toHaveValue("Ma. José");

  await page.reload();
  await expect(page.getByLabel("First name")).toHaveValue("Ma. José");
  await expect(page.getByLabel("Last name")).toHaveValue("Dela Cruz-O'Brien");
  await expect(accountMenu(page, "Ma. José Dela Cruz-O'Brien")).toBeVisible();
});

test("an empty last name is allowed", async ({ page }) => {
  await register(page, "solo.name");
  await page.goto("/account/profile");
  await save(page, "Solo", "   ");
  await expect(page.getByText("Profile updated.")).toBeVisible();
  await expect(accountMenu(page, "Solo")).toBeVisible();
});

test("shows errors and keeps what was typed", async ({ page }) => {
  await register(page, "bad.input");
  await page.goto("/account/profile");

  await save(page, "   ", "Cruz");
  await expect(page.locator("#firstName-error")).toHaveText("Enter your first name.");
  await expect(page.getByLabel("First name")).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByLabel("Last name")).toHaveValue("Cruz");

  await save(page, "<script>alert(1)</script>", "Cruz");
  await expect(page.locator("#firstName-error")).toHaveText(
    "Use letters, spaces, apostrophes, hyphens or periods only.",
  );
  await expect(page.getByLabel("First name")).toHaveValue("<script>alert(1)</script>");

  await save(page, "A".repeat(51), "Cruz");
  await expect(page.locator("#firstName-error")).toHaveText("First name must be at most 50 characters.");

  // Nothing was saved.
  await expect(accountMenu(page, "Bad Input")).toBeVisible();
});

test("saves personal information and shows the age", async ({ page }) => {
  await register(page, "maria.santos");
  await page.goto("/account/profile");

  await expect(page.getByLabel("Middle name")).toHaveValue("");
  await expect(page.getByLabel("Date of birth")).toHaveValue("");
  await expect(page.getByLabel("Marital status")).toHaveValue("");

  await page.getByLabel("Middle name").fill("Reyes");
  const birth = new Date();
  birth.setFullYear(birth.getFullYear() - 30);
  birth.setDate(birth.getDate() - 10);
  const birthDate = birth.toISOString().slice(0, 10);
  await page.getByLabel("Date of birth").fill(birthDate);
  // The age is worked out right away, before saving.
  await expect(page.getByRole("status")).toHaveText("30 years old");
  await page.getByLabel("Marital status").selectOption({ label: "Legally separated" });
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible();

  await page.reload();
  await expect(page.getByLabel("Middle name")).toHaveValue("Reyes");
  await expect(page.getByLabel("Date of birth")).toHaveValue(birthDate);
  await expect(page.getByRole("status")).toHaveText("30 years old");
  await expect(page.getByLabel("Marital status")).toHaveValue("LEGALLY_SEPARATED");
  // The display name is still "First Last".
  await expect(accountMenu(page, "Maria Santos")).toBeVisible();

  // Clearing the optional fields saves them as empty.
  await page.getByLabel("Middle name").fill("");
  await page.getByLabel("Date of birth").fill("");
  await page.getByLabel("Marital status").selectOption("");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile updated.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Date of birth")).toHaveValue("");
  await expect(page.getByRole("status")).toHaveText("—");
});

test("refuses a date of birth under 18", async ({ page }) => {
  await register(page, "too.young");
  await page.goto("/account/profile");
  const birth = new Date();
  birth.setFullYear(birth.getFullYear() - 10);
  await page.getByLabel("Date of birth").fill(birth.toISOString().slice(0, 10));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.locator("#birthDate-error")).toHaveText("You must be at least 18 years old.");
});
