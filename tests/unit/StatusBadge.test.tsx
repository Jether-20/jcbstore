import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatusBadge, statusLabel, statusTone } from "@/components/StatusBadge";

describe("StatusBadge", () => {
  it.each([
    ["PENDING", "warning"],
    ["AWAITING_PAYMENT", "warning"],
    ["APPROVED", "success"],
    ["PAID", "success"],
    ["SHIPPED", "info"],
    ["REJECTED", "danger"],
    ["SUSPENDED", "danger"],
    ["refunded", "danger"],
    ["active", "success"],
    ["SOMETHING_ELSE", "neutral"],
  ])("%s uses the %s style (docs/05 2.5)", (status, tone) => {
    expect(statusTone(status)).toBe(tone);
  });

  it("uses sentence case", () => {
    expect(statusLabel("AWAITING_PAYMENT")).toBe("Awaiting payment");
    expect(statusLabel("paid")).toBe("Paid");
  });

  it("can show its own label", () => {
    render(<StatusBadge status="PENDING" label="Pending review" />);
    expect(screen.getByText("Pending review")).toHaveClass("bg-warning-50", "text-warning-800");
  });
});
