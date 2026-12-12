import { describe, expect, it } from "vitest";
import { NAME_MAX, profileNameSchema } from "@/lib/validation/profile";

// US-03 name rules: first name required, last name optional, letters and a few separators, max 50.
const parse = (fields: Record<string, string>) => profileNameSchema.safeParse(fields);
const firstError = (fields: Record<string, string>) => {
  const result = parse(fields);
  return result.success ? undefined : result.error.issues[0];
};

describe("profileNameSchema", () => {
  it.each([
    ["José", "Rizal"],
    ["Ma. Clara", "Dela Cruz"],
    ["Jean-Luc", "O'Brien"],
    ["Ana", "D’Souza"],
    ["Peñafrancia", "Ñoño"],
    ["李", "小龙"],
  ])("accepts %s %s", (firstName, lastName) => {
    expect(parse({ firstName, lastName })).toEqual({ success: true, data: { firstName, lastName } });
  });

  it("trims and collapses spaces", () => {
    expect(parse({ firstName: "  Juan   Carlos ", lastName: " dela   Cruz " }).data).toEqual({
      firstName: "Juan Carlos",
      lastName: "dela Cruz",
    });
  });

  it("stores accented letters in one Unicode form (NFC)", () => {
    const decomposed = "Jose\u0301"; // e + combining acute
    expect(parse({ firstName: decomposed, lastName: "" }).data?.firstName).toBe("José");
  });

  it.each<Record<string, string>>([{ lastName: "" }, { lastName: "   " }, {}])(
    "turns an empty last name into null (%o)",
    (last) => {
      expect(parse({ firstName: "Juan", ...last }).data).toEqual({ firstName: "Juan", lastName: null });
    },
  );

  it.each(["", "   ", "\t\n"])("requires a first name (%j)", (firstName) => {
    expect(firstError({ firstName, lastName: "Cruz" })).toMatchObject({
      path: ["firstName"],
      message: "Enter your first name.",
    });
  });

  it("limits each name to 50 characters", () => {
    expect(parse({ firstName: "A".repeat(NAME_MAX), lastName: "B".repeat(NAME_MAX) }).success).toBe(true);
    expect(firstError({ firstName: "A".repeat(NAME_MAX + 1) })?.message).toBe(
      "First name must be at most 50 characters.",
    );
    expect(firstError({ firstName: "A", lastName: "B".repeat(NAME_MAX + 1) })?.message).toBe(
      "Last name must be at most 50 characters.",
    );
  });

  it.each(["<script>alert(1)</script>", "Juan2", "Juan 😀", "Juan<b>", "Juan@home", "Juan_Cruz"])(
    "rejects %j in either name",
    (bad) => {
      expect(firstError({ firstName: bad })?.message).toBe(
        "Use letters, spaces, apostrophes, hyphens or periods only.",
      );
      expect(firstError({ firstName: "Juan", lastName: bad })?.message).toBe(
        "Use letters, spaces, apostrophes, hyphens or periods only.",
      );
    },
  );

  it.each(["email", "role", "id", "name"])("rejects an extra %s field", (key) => {
    expect(firstError({ firstName: "Juan", [key]: "x" })?.code).toBe("unrecognized_keys");
  });
});

describe("profileNameSchema look-alike blanks", () => {
  it.each(["-", ".", "'", "- .", "\u0301\u0301", "\u3164", "Juan\u3164", "\u115F"])("rejects %j", (bad) => {
    expect(firstError({ firstName: bad })?.message).toBe("Use letters, spaces, apostrophes, hyphens or periods only.");
  });

  it.each(["\u202EJuan", "Ju\u200Ban"])("rejects bidi and zero-width characters (%j)", (bad) => {
    expect(parse({ firstName: bad }).success).toBe(false);
  });
});
