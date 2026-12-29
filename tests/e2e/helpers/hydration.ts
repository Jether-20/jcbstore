import { expect, type Locator } from "@playwright/test";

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
