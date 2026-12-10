import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "@/app/App";
import { cn } from "@/lib/utils";

describe("App scaffold", () => {
  it("renders the application heading", () => {
    render(<App />);
    expect(
      screen.getByRole("heading", { name: "Drainage Overflow Monitor" }),
    ).toBeInTheDocument();
  });

  it("merges Tailwind utility classes cleanly", () => {
    expect(cn("px-2 py-1", "px-4")).toBe("py-1 px-4");
  });
});
