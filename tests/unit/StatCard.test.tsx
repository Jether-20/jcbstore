import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StatCard } from "@/components/StatCard";

describe("StatCard", () => {
  it("shows the label, value and hint", () => {
    render(<StatCard label="Clicks" value="128" hint="Last 30 days" />);

    expect(screen.getByText("Clicks")).toBeInTheDocument();
    expect(screen.getByText("128")).toBeInTheDocument();
    expect(screen.getByText("Last 30 days")).toBeInTheDocument();
  });

  it("hides the hint when none is given", () => {
    render(<StatCard label="Clicks" value="128" />);

    expect(screen.queryByText("Last 30 days")).not.toBeInTheDocument();
  });
});
