import { describe, expect, it } from "vitest";
import { withVerifiedSsl } from "@/lib/db-url";

describe("withVerifiedSsl", () => {
  it.each(["prefer", "require", "verify-ca"])("turns sslmode=%s into verify-full", (mode) => {
    const url = `postgresql://u:p@host.neon.tech/neondb?sslmode=${mode}&channel_binding=require`;
    expect(withVerifiedSsl(url)).toBe(
      "postgresql://u:p@host.neon.tech/neondb?sslmode=verify-full&channel_binding=require",
    );
  });

  it("leaves other URLs unchanged", () => {
    expect(withVerifiedSsl("postgresql://u:p@localhost/db")).toBe("postgresql://u:p@localhost/db");
    expect(withVerifiedSsl("postgresql://u:p@host/db?sslmode=disable")).toBe(
      "postgresql://u:p@host/db?sslmode=disable",
    );
    expect(withVerifiedSsl(undefined)).toBeUndefined();
    expect(withVerifiedSsl("not a url")).toBe("not a url");
  });
});
