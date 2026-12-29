import { expect, test, type Page } from "@playwright/test";
import { deleteCategories, disconnect, setRole } from "./helpers/db";

// US-05 Admin manages categories. Each test registers its own account (unique email) and makes it
// ADMIN straight in the database (the promote script does the same for production). Category names
// carry a per-run tag so parallel tests and earlier runs never clash.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";
const RUN = `Zz${Date.now().toString(36)}`;
const SLUG_PREFIX = RUN.toLowerCase();

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

test.afterAll(async () => {
  await deleteCategories(SLUG_PREFIX);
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

/** Run `body` as an admin; the account is always set back to CUSTOMER (it has a known password). */
async function asAdmin(page: Page, local: string, body: () => Promise<void>) {
  const email = await register(page, local);
  try {
    await setRole(email, "ADMIN");
    await body();
  } finally {
    await setRole(email, "CUSTOMER");
  }
}

async function addCategory(page: Page, name: string) {
  await page.getByLabel("New category").fill(name);
  await page.getByRole("button", { name: "Add category" }).click();
}

test("an admin creates a category, sees its slug, and cannot add it again in another case", async ({ page }) => {
  await asAdmin(page, "cat.admin", async () => {
    await page.goto("/admin");
    await page.getByRole("navigation", { name: "Admin" }).getByRole("link", { name: "Categories" }).click();
    await expect(page).toHaveURL("/admin/categories");
    await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible();

    const name = `${RUN} Tea & Non-Coffee`;
    await addCategory(page, `  ${name}  `);
    await expect(page.getByText("Category added.")).toBeVisible();
    const row = page.getByRole("row", { name: new RegExp(name) });
    await expect(row).toContainText(`${SLUG_PREFIX}-tea-and-non-coffee`);
    await expect(row.getByRole("cell").nth(2)).toHaveText("0");
    // The field is empty again after a save.
    await expect(page.getByLabel("New category")).toHaveValue("");

    await addCategory(page, name.toUpperCase());
    await expect(page.getByText("A category with this name already exists.")).toBeVisible();
    await expect(page.getByLabel("New category")).toHaveValue(name.toUpperCase());
    await expect(page.getByRole("row", { name: new RegExp(name, "i") })).toHaveCount(1);
  });
});

test("an admin renames a category and the slug follows the name", async ({ page }) => {
  await asAdmin(page, "rename.admin", async () => {
    await page.goto("/admin/categories");
    const before = `${RUN} Gadgets`;
    const after = `${RUN} Tech Accessories`;
    await addCategory(page, before);
    await expect(page.getByText("Category added.")).toBeVisible();

    await page
      .getByRole("row", { name: new RegExp(before) })
      .getByRole("button", { name: `Actions for ${before}` })
      .click();
    await page.getByRole("menuitem", { name: "Rename" }).click();
    const dialog = page.getByRole("dialog", { name: "Rename category" });
    await expect(dialog.getByLabel("Name")).toHaveValue(before);

    // An invalid name keeps the dialog open with the error.
    await dialog.getByLabel("Name").fill("<b>bold</b>");
    await expect(dialog.getByLabel("Name")).toHaveValue("<b>bold</b>");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(dialog.getByText("Start with a letter.", { exact: false })).toBeVisible();

    await dialog.getByLabel("Name").fill(after);
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Category renamed.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("row", { name: new RegExp(after) })).toContainText(`${SLUG_PREFIX}-tech-accessories`);
    await expect(page.getByRole("row", { name: new RegExp(before) })).toHaveCount(0);
  });
});

test("on a phone the table becomes cards and the sidebar opens from a menu button", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await asAdmin(page, "phone.admin", async () => {
    await page.goto("/admin/categories");
    const name = `${RUN} Phone Cases`;
    await addCategory(page, name);
    await expect(page.getByText("Category added.")).toBeVisible();
    await expect(page.getByRole("table")).toBeHidden();
    await expect(page.getByRole("list", { name: "Categories" }).getByText(name)).toBeVisible();

    await page.getByRole("button", { name: "Admin menu" }).click();
    await page.getByRole("dialog").getByRole("link", { name: "Dashboard" }).click();
    await expect(page).toHaveURL("/admin");
  });
});

test("guests and customers cannot open the categories page", async ({ page, context }) => {
  await page.goto("/admin/categories");
  await expect(page).toHaveURL("/login?next=%2Fadmin%2Fcategories");

  await register(page, "not.admin");
  await page.goto("/admin/categories");
  await expect(page).toHaveURL("/");
  await context.clearCookies();
});
