import { expect, type Locator, type Page } from "@playwright/test";

/**
 * Waits until React has hydrated this element. The server's HTML shows a button or a field before
 * its JavaScript runs; on a busy machine a test can use it in that gap. A click is then lost, and
 * text typed in a field can be reset. React stores its props on each element it has hydrated.
 */
export async function hydrated(locator: Locator): Promise<Locator> {
  await expect
    .poll(() => locator.evaluate((el) => Object.keys(el).some((key) => key.startsWith("__reactProps$"))), {
      message: "element is hydrated",
    })
    .toBe(true);
  return locator;
}

/**
 * Opens a page but holds its JavaScript, like a slow connection: the server's HTML can be used and
 * React has not hydrated it. Call the returned function to let the JavaScript load.
 */
export async function gotoBeforeHydration(page: Page, path: string): Promise<() => void> {
  let release = () => {};
  const released = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/_next\/static\/.*\.js/, async (route) => {
    await released;
    await route.continue();
  });
  // "commit": the load event would wait for the held scripts.
  await page.goto(path, { waitUntil: "commit" });
  return release;
}
