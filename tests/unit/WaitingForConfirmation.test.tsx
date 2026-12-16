import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// The "Waiting for confirmation" state of the payment result page (US-15).
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const { WaitingForConfirmation } = await import("@/app/checkout/result/WaitingForConfirmation");

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
});
afterEach(() => vi.useRealTimers());

const step = async (ms: number) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

describe("WaitingForConfirmation", () => {
  it("re-renders the page every 3 seconds while waiting", async () => {
    const { container } = render(<WaitingForConfirmation orderNumber="JCB-20261216-0006" />);
    expect(container.querySelector(".animate-spin")).not.toBeNull();
    for (let i = 0; i < 3; i++) await step(3_000);
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("stops refreshing and stops the spinner after about 2 minutes", async () => {
    const { container } = render(<WaitingForConfirmation orderNumber="JCB-20261216-0006" />);
    for (let i = 0; i < 45; i++) await step(3_000);
    expect(refresh).toHaveBeenCalledTimes(40);
    expect(container.querySelector(".animate-spin")).toBeNull();
    expect(screen.getByText(/taking longer than usual/)).toBeTruthy();
  });

  it("keeps the order number on one line", () => {
    render(<WaitingForConfirmation orderNumber="JCB-20261216-0006" />);
    expect(screen.getByText("JCB-20261216-0006").className).toContain("whitespace-nowrap");
  });
});
