import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErrorNotice } from "@/components/ErrorNotice";

beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));
afterEach(cleanup);

describe("ErrorNotice (TS-12b)", () => {
  it("shows the error code but never the message, and can try again", () => {
    const retry = vi.fn();
    render(<ErrorNotice error={Object.assign(new Error("secret detail"), { digest: "12345" })} retry={retry} />);
    expect(screen.getByRole("alert").textContent).toContain("Error code: 12345");
    expect(document.body.textContent).not.toContain("secret detail");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledOnce();
  });

  it("copes with a thrown value that is not an Error", () => {
    render(<ErrorNotice error="oops" retry={() => {}} />);
    expect(document.body.textContent).not.toMatch(/oops|Error code/);
  });
});
