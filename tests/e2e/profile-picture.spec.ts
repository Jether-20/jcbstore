import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";

// US-03b Profile picture. Each test registers its own account (unique email). Without Blob
// credentials in development, pictures are written to public/uploads/avatars/.
const unique = (local: string) => `${local}+e2e${Date.now()}${Math.floor(Math.random() * 1000)}@jcbstore.test`;
const randomIp = () => `198.51.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
const PASSWORD = "secret123";

test.beforeEach(async ({ page }) => {
  await page.setExtraHTTPHeaders({ "x-forwarded-for": randomIp() });
});

async function register(page: Page, local: string) {
  await page.goto("/register");
  await page.getByLabel("Email").fill(unique(local));
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByLabel("Confirm password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/account/profile");
}

const photo = (width = 600, height = 400, r = 200) =>
  sharp({ create: { width, height, channels: 3, background: { r, g: 90, b: 60 } } })
    .jpeg()
    .toBuffer();

const upload = (page: Page, file: { name: string; mimeType: string; buffer: Buffer }) =>
  page.locator("#avatar-upload").setInputFiles(file);

const profilePicture = (page: Page) => page.getByRole("img", { name: "Your profile picture" });
const headerButton = (page: Page, name: string) =>
  page.getByRole("button", { name: `Account menu for ${name}`, exact: true });

// On Windows, `next dev` keeps files it has served open, so local deletes fail there (EBUSY).
// Deleting is checked on Linux (CI) and in the unit tests.
const deletes = process.platform !== "win32";

/** The file behind a local upload URL (/_next/image?url=…), to check it is deleted later. */
async function storedFile(page: Page) {
  const src = (await profilePicture(page).getAttribute("src")) ?? "";
  const url = decodeURIComponent(new URL(src, "http://x").searchParams.get("url") ?? "");
  expect(url).toMatch(/^\/uploads\/avatars\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.webp$/);
  return path.join(process.cwd(), "public", ...url.split("/").filter(Boolean));
}

test("shows initials, uploads, replaces and removes a picture", async ({ page }) => {
  await register(page, "pia.santos");

  // No picture yet: initials on the page and in the header.
  await expect(page.getByRole("img", { name: "Pia Santos (no picture)" })).toHaveText("PS");
  await expect(headerButton(page, "Pia Santos")).toContainText("PS");
  await expect(page.getByRole("button", { name: "Remove" })).toHaveCount(0);

  await upload(page, { name: "me.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(page.getByText("Profile picture added.")).toBeVisible();
  await expect(profilePicture(page)).toBeVisible();
  // The header shows it at once, without a reload: an image instead of the initials.
  await expect(headerButton(page, "Pia Santos").locator("img")).toBeVisible();
  await expect(headerButton(page, "Pia Santos")).not.toContainText("PS");
  const first = await storedFile(page);
  expect(existsSync(first)).toBe(true);
  const [w, h] = await sharp(first)
    .metadata()
    .then((m) => [m.width, m.height]);
  expect([w, h]).toEqual([512, 512]);

  // Replace: the old file is deleted.
  await upload(page, {
    name: "new.png",
    mimeType: "image/png",
    buffer: await sharp(await photo(300, 300, 20))
      .png()
      .toBuffer(),
  });
  await expect(page.getByText("Profile picture changed.")).toBeVisible();
  await expect.poll(() => storedFile(page)).not.toBe(first);
  const second = await storedFile(page);
  if (deletes) expect(existsSync(first)).toBe(false);
  expect(existsSync(second)).toBe(true);

  // It stays after a reload.
  await page.reload();
  await expect(profilePicture(page)).toBeVisible();

  // Remove asks first; Cancel keeps it.
  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).click();
  await expect(profilePicture(page)).toBeVisible();

  await page.getByRole("button", { name: "Remove" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Remove" }).click();
  await expect(page.getByText("Profile picture removed.")).toBeVisible();
  await expect(page.getByRole("img", { name: "Pia Santos (no picture)" })).toHaveText("PS");
  await expect(headerButton(page, "Pia Santos")).toContainText("PS");
  if (deletes) expect(existsSync(second)).toBe(false);
});

test("refuses files that are not pictures, too big or too small", async ({ page }) => {
  await register(page, "leo.reyes");

  await upload(page, { name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
  await expect(page.locator("#avatar-error")).toHaveText("Use a JPEG, PNG or WebP image.");

  // Named and typed as a JPEG, but its bytes are not: only the server can tell.
  await upload(page, { name: "virus.jpg", mimeType: "image/jpeg", buffer: Buffer.from("MZ not an image") });
  await expect(page.locator("#avatar-error")).toHaveText("Use a JPEG, PNG or WebP image.");

  const big = Buffer.alloc(2 * 1024 * 1024 + 1);
  big.set([0xff, 0xd8, 0xff]);
  await upload(page, { name: "big.jpg", mimeType: "image/jpeg", buffer: big });
  await expect(page.locator("#avatar-error")).toHaveText("Use an image of at most 2 MB.");

  await upload(page, { name: "tiny.jpg", mimeType: "image/jpeg", buffer: await photo(200, 200) });
  await expect(page.locator("#avatar-error")).toHaveText("Use an image of at least 256×256 pixels.");

  await expect(page.getByRole("img", { name: "Leo Reyes (no picture)" })).toBeVisible();
});

test("the Better Auth update-user route is closed", async ({ page }) => {
  await register(page, "ana.lim");
  const response = await page.request.post("/api/auth/update-user", {
    data: { image: "https://evil.example/a.webp", name: "Hacker" },
  });
  expect(response.status()).toBe(404);
  await page.reload();
  await expect(page.getByRole("img", { name: "Ana Lim (no picture)" })).toBeVisible();
});

test("fits a phone screen", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await register(page, "mia.tan");
  await upload(page, { name: "me.jpg", mimeType: "image/jpeg", buffer: await photo() });
  await expect(profilePicture(page)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
