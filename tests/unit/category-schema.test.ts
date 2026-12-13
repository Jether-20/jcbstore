import { describe, expect, it } from "vitest";
import { createCategorySchema, renameCategorySchema } from "@/lib/validation/category";

const ID = "019b1d2e-3f40-7a5b-8c6d-7e8f90a1b2c3";
const nameError = (name: string) => {
  const r = createCategorySchema.safeParse({ name });
  return r.success ? undefined : r.error.issues[0].message;
};

describe("createCategorySchema", () => {
  it.each([
    ["Coffee", "Coffee"],
    ["  Tea  &   Non-Coffee ", "Tea & Non-Coffee"],
    ["Kids' Toys", "Kids' Toys"],
    ["Kids’ Toys", "Kids’ Toys"],
    ["Bags, Wallets & More", "Bags, Wallets & More"],
    ["Ultra 4K TVs", "Ultra 4K TVs"],
    ["Café", "Café"],
  ])("accepts %j as %j", (input, name) => {
    expect(createCategorySchema.parse({ name: input })).toEqual({ name });
  });

  it("stores accented letters in one Unicode form", () => {
    const decomposed = "Café"; // e + combining acute
    expect(createCategorySchema.parse({ name: decomposed }).name).toBe("Café");
  });

  it("requires a name", () => {
    expect(nameError("")).toBe("Enter a category name.");
    expect(nameError("   ")).toBe("Enter a category name.");
  });

  it("limits the length to 2–40 characters", () => {
    expect(nameError("A")).toBe("Use at least 2 characters.");
    expect(nameError("A".repeat(40))).toBeUndefined();
    expect(nameError("A".repeat(41))).toBe("Use at most 40 characters.");
  });

  it.each(["<script>alert(1)</script>", "Coffee<b>", "Tea/Coffee", "Snacks 🍪", "4K TVs", "-Coffee", "'Tea"])(
    "rejects %j",
    (name) => {
      expect(nameError(name)).toBe("Start with a letter. Use letters, numbers, spaces and & - ' , . only.");
    },
  );

  it("rejects a name that would have an empty link", () => {
    expect(nameError("日本")).toBe("Use at least one letter from A to Z or a number.");
  });

  it("rejects extra fields such as a slug or id", () => {
    expect(createCategorySchema.safeParse({ name: "Coffee", slug: "evil" }).success).toBe(false);
    expect(createCategorySchema.safeParse({ name: "Coffee", id: ID }).success).toBe(false);
  });
});

describe("renameCategorySchema", () => {
  it("accepts an id and a name", () => {
    expect(renameCategorySchema.parse({ id: ID, name: " Coffee " })).toEqual({ id: ID, name: "Coffee" });
  });

  it("rejects a missing or bad id", () => {
    expect(renameCategorySchema.safeParse({ name: "Coffee" }).success).toBe(false);
    expect(renameCategorySchema.safeParse({ id: "1 OR 1=1", name: "Coffee" }).success).toBe(false);
  });

  it("rejects extra fields", () => {
    expect(renameCategorySchema.safeParse({ id: ID, name: "Coffee", slug: "x" }).success).toBe(false);
  });
});
