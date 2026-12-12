import { describe, expect, it } from "vitest";
import { NAME_MAX, profileSchema } from "@/lib/validation/profile";

// US-03 name rules (first name required; middle and last optional; letters and a few separators;
// max 50) and US-03a personal info (date of birth 18+, marital status).
const TODAY = "2026-12-12";
const parse = (fields: Record<string, string>) => profileSchema(TODAY).safeParse(fields);
const EMPTY = { middleName: null, lastName: null, birthDate: null, maritalStatus: null };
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
    expect(parse({ firstName, lastName })).toEqual({ success: true, data: { ...EMPTY, firstName, lastName } });
  });

  it("trims and collapses spaces", () => {
    expect(parse({ firstName: "  Juan   Carlos ", lastName: " dela   Cruz " }).data).toMatchObject({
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
      expect(parse({ firstName: "Juan", ...last }).data).toEqual({ ...EMPTY, firstName: "Juan" });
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

describe("middle name", () => {
  it("is optional and follows the name rules", () => {
    expect(parse({ firstName: "Juan", middleName: "  Santos " }).data?.middleName).toBe("Santos");
    expect(parse({ firstName: "Juan", middleName: "" }).data?.middleName).toBeNull();
    expect(firstError({ firstName: "Juan", middleName: "S4ntos" })?.message).toBe(
      "Use letters, spaces, apostrophes, hyphens or periods only.",
    );
    expect(firstError({ firstName: "Juan", middleName: "A".repeat(NAME_MAX + 1) })?.message).toBe(
      "Middle name must be at most 50 characters.",
    );
  });
});

describe("date of birth", () => {
  it.each([
    ["2008-12-12", "2008-12-12"], // turns 18 today
    ["1990-02-28", "1990-02-28"],
    ["1906-12-13", "1906-12-13"], // 119
  ])("accepts %s", (birthDate, expected) => {
    expect(parse({ firstName: "Juan", birthDate }).data?.birthDate).toBe(expected);
  });

  it("is optional", () => {
    expect(parse({ firstName: "Juan", birthDate: "" }).data?.birthDate).toBeNull();
  });

  it.each(["2008-12-13", "2020-01-01", "2027-01-01"])("rejects someone under 18 (%s)", (birthDate) => {
    expect(firstError({ firstName: "Juan", birthDate })?.message).toBe("You must be at least 18 years old.");
  });

  it.each(["1800-01-01", "2001-02-29", "2001-13-01", "12/31/1990", "abc", "1990-1-1"])(
    "rejects an impossible date (%s)",
    (birthDate) => {
      expect(firstError({ firstName: "Juan", birthDate })?.message).toBe("Enter a valid date.");
    },
  );
});

describe("marital status", () => {
  it.each(["SINGLE", "MARRIED", "WIDOWED", "LEGALLY_SEPARATED", "ANNULLED", "PREFER_NOT_TO_SAY"])(
    "accepts %s",
    (maritalStatus) => {
      expect(parse({ firstName: "Juan", maritalStatus }).data?.maritalStatus).toBe(maritalStatus);
    },
  );

  it("is optional", () => {
    expect(parse({ firstName: "Juan", maritalStatus: "" }).data?.maritalStatus).toBeNull();
  });

  it.each(["DIVORCED", "single", "<b>"])("rejects %s", (maritalStatus) => {
    expect(firstError({ firstName: "Juan", maritalStatus })?.message).toBe("Choose an option from the list.");
  });
});
