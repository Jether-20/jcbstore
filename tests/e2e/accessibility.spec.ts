import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

// TS-10 (NFR-UX-01, NFR-UX-02): the public pages at the three supported widths. axe checks the WCAG
// 2.1 A and AA rules a program can check (contrast, names, labels, roles); the page must not scroll
// sideways. Uses seeded products only.
const PAGES = [
  ["home", "/"],
  ["product list", "/products?category=pastries-and-bread"],
  ["search without results", "/products?q=zzqqxxnothing"],
  ["product", "/products/americano"],
  ["sold-out product", "/products/pan-de-sal"],
  ["store", "/store/brew-haven-coffee"],
  ["cart", "/cart"],
  ["login", "/login"],
  ["register", "/register"],
] as const;
const WIDTHS = [375, 768, 1280];

test.describe.configure({ timeout: 90_000 });

/** Rule, element and reason of each problem, so a failure says what to fix. */
async function problems(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(" ")}: ${n.failureSummary}`));
}

for (const [name, path] of PAGES) {
  test(`${name} page is accessible and fits every width`, async ({ page }) => {
    await page.goto(path);
    // The list and the cart show a skeleton first.
    await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(overflow, `sideways scroll at ${width}px`).toBeLessThanOrEqual(0);
      expect(await problems(page), `axe at ${width}px`).toEqual([]);
    }
  });
}

test("the product page works with the keyboard alone, with a visible focus", async ({ page }) => {
  await page.goto("/products/americano");
  const add = page.getByRole("main").getByRole("button", { name: "Add to cart" });
  await expect(add).toBeEnabled();
  for (let i = 0; i < 40 && !(await add.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const style = getComputedStyle(document.activeElement!);
      return style.outlineStyle !== "none" || style.boxShadow !== "none";
    });
    expect(ring, `focus is visible after ${i + 1} tabs`).toBe(true);
  }
  await expect(add).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText(/Added to cart/)).toBeVisible();
});
