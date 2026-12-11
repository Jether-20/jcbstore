import { describe, expect, it } from "vitest";
import { EMAIL_MAX, loginSchema, registerSchema } from "@/lib/validation/auth";

const valid = { email: "john.doe@gmail.com", password: "secret12", confirmPassword: "secret12" };

function errors(input: Record<string, unknown>) {
  const result = registerSchema.safeParse(input);
  return result.success ? {} : Object.fromEntries(result.error.issues.map((i) => [i.path[0], i.message]));
}

describe("registerSchema (US-01)", () => {
  it("accepts a valid form", () => {
    expect(registerSchema.safeParse(valid).success).toBe(true);
  });

  it("trims and lower-cases the email", () => {
    const result = registerSchema.parse({ ...valid, email: "  John.Doe@Gmail.COM " });
    expect(result.email).toBe("john.doe@gmail.com");
  });

  it("rejects an invalid email", () => {
    expect(errors({ ...valid, email: "not-an-email" })).toHaveProperty("email");
    expect(errors({ ...valid, email: "   " })).toHaveProperty("email");
  });

  it("rejects a password under 8 characters and accepts exactly 8", () => {
    expect(errors({ ...valid, password: "1234567", confirmPassword: "1234567" }).password).toBe(
      "Password must be at least 8 characters.",
    );
    expect(registerSchema.safeParse({ ...valid, password: "12345678", confirmPassword: "12345678" }).success).toBe(
      true,
    );
  });

  it("rejects a password over 128 characters", () => {
    const long = "a".repeat(129);
    expect(errors({ ...valid, password: long, confirmPassword: long })).toHaveProperty("password");
  });

  it("keeps spaces in the password but rejects one made only of spaces", () => {
    expect(registerSchema.parse({ ...valid, password: " pass word ", confirmPassword: " pass word " }).password).toBe(
      " pass word ",
    );
    expect(errors({ ...valid, password: "        ", confirmPassword: "        " }).password).toBe(
      "Password cannot be only spaces.",
    );
  });

  it("rejects a confirm password that does not match", () => {
    expect(errors({ ...valid, confirmPassword: "secret13" }).confirmPassword).toBe("Passwords do not match.");
  });

  it("rejects an email longer than 254 characters", () => {
    const email = `${"a".repeat(EMAIL_MAX)}@gmail.com`;
    expect(errors({ ...valid, email }).email).toBe("Email is too long.");
  });

  it("makes next a safe local path, defaulting to /", () => {
    expect(registerSchema.parse(valid).next).toBe("/");
    expect(registerSchema.parse({ ...valid, next: "/cart" }).next).toBe("/cart");
    expect(registerSchema.parse({ ...valid, next: "/\\evil.com" }).next).toBe("/");
  });

  it("rejects unknown fields such as role or name", () => {
    expect(registerSchema.safeParse({ ...valid, role: "ADMIN" }).success).toBe(false);
    expect(registerSchema.safeParse({ ...valid, name: "Hacker" }).success).toBe(false);
  });
});

describe("loginSchema (US-02)", () => {
  const login = { email: " John.Doe@Gmail.com ", password: "secret12" };

  it("normalizes the email and defaults next and rememberMe", () => {
    expect(loginSchema.parse(login)).toEqual({
      email: "john.doe@gmail.com",
      password: "secret12",
      rememberMe: false,
      next: "/",
    });
  });

  it("reads the remember me checkbox", () => {
    expect(loginSchema.parse({ ...login, rememberMe: "on" }).rememberMe).toBe(true);
    expect(loginSchema.safeParse({ ...login, rememberMe: "yes" }).success).toBe(false);
  });

  it("keeps the password exactly as typed and rejects one over 128 characters", () => {
    expect(loginSchema.parse({ ...login, password: " pass word " }).password).toBe(" pass word ");
    expect(loginSchema.safeParse({ ...login, password: "a".repeat(129) }).success).toBe(false);
  });

  it("makes next a safe local path", () => {
    expect(loginSchema.parse({ ...login, next: "/account" }).next).toBe("/account");
    expect(loginSchema.parse({ ...login, next: "//evil.com" }).next).toBe("/");
  });

  it("rejects an empty password, an invalid email and unknown fields", () => {
    expect(loginSchema.safeParse({ ...login, password: "" }).success).toBe(false);
    expect(loginSchema.safeParse({ ...login, email: "nope" }).success).toBe(false);
    expect(loginSchema.safeParse({ ...login, role: "ADMIN" }).success).toBe(false);
  });
});
