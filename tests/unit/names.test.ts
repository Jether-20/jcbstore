import { describe, expect, it } from "vitest";
import { fullName, namesFromEmail } from "@/server/domain/names";

describe("namesFromEmail (FR-AUTH-02)", () => {
  it.each([
    // Acceptance criteria (US-01)
    ["john.doe@gmail.com", "John", "Doe" as string | null],
    ["johndoe@gmail.com", "Johndoe", null],
    // Every separator
    ["john_doe@gmail.com", "John", "Doe"],
    ["john-doe@gmail.com", "John", "Doe"],
    // Three or more parts: the rest is the last name
    ["john.doe.smith@gmail.com", "John", "Doe Smith"],
    ["mary-jane.doe@gmail.com", "Mary", "Jane Doe"],
    // +tag is dropped
    ["john.doe+shop@gmail.com", "John", "Doe"],
    ["johndoe+shop@gmail.com", "Johndoe", null],
    // Case: first letter upper, rest lower
    ["JOHN.DOE@GMAIL.COM", "John", "Doe"],
    ["mCdonald@gmail.com", "Mcdonald", null],
    // Empty pieces are ignored
    ["john..doe@gmail.com", "John", "Doe"],
    [".john@gmail.com", "John", null],
    ["john-@gmail.com", "John", null],
    ["_john__doe_@gmail.com", "John", "Doe"],
    // Digits and single letters stay
    ["john123@gmail.com", "John123", null],
    ["j@gmail.com", "J", null],
    // Surrounding whitespace
    ["  john.doe@gmail.com  ", "John", "Doe"],
  ])("%s → %s / %s", (email, firstName, lastName) => {
    expect(namesFromEmail(email)).toEqual({ firstName, lastName });
  });

  it("never returns an empty first name", () => {
    for (const email of ["...@gmail.com", "+tag@gmail.com", "-_.@gmail.com"]) {
      expect(namesFromEmail(email).firstName).not.toBe("");
    }
  });
});

describe("fullName", () => {
  it("joins first and last name", () => {
    expect(fullName({ firstName: "John", lastName: "Doe" })).toBe("John Doe");
  });

  it("uses only the first name when there is no last name", () => {
    expect(fullName({ firstName: "Johndoe", lastName: null })).toBe("Johndoe");
  });
});
