import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PasswordInput } from "@/components/PasswordInput";

afterEach(cleanup);

describe("PasswordInput", () => {
  it("is hidden at first; the eye button shows and hides it and keeps the text", () => {
    render(<PasswordInput id="password" name="password" data-testid="field" />);
    const field = screen.getByTestId<HTMLInputElement>("field");
    fireEvent.change(field, { target: { value: "secret123" } });
    expect(field.type).toBe("password");

    fireEvent.click(screen.getByRole("button", { name: "Show password" }));
    expect(field.type).toBe("text");
    expect(field.value).toBe("secret123");

    fireEvent.click(screen.getByRole("button", { name: "Hide password" }));
    expect(field.type).toBe("password");
    expect(field.value).toBe("secret123");
  });

  it("does not submit the form", () => {
    let submits = 0;
    render(
      <form onSubmit={() => submits++}>
        <PasswordInput toggleLabel="password confirmation" />
      </form>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Show password confirmation" }));
    expect(submits).toBe(0);
  });
});
