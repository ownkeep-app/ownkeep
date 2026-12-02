import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { outlineColorClass, personColorClass } from "@/lib/category-color";
import { PersonBadge, PolicyKindBadge } from "./parts";

describe("PersonBadge", () => {
  it("shows the name in the person's tint", () => {
    render(<PersonBadge name=" Sam " />);
    const badge = screen.getByText("Sam");
    expect(badge).toHaveAttribute("title", "Sam");
    for (const token of personColorClass("Sam").split(" ")) {
      expect(badge).toHaveClass(token);
    }
  });

  it("shows a dash when nobody is insured", () => {
    render(<PersonBadge name="  " />);
    expect(screen.getByText("-")).toBeVisible();
  });
});

describe("PolicyKindBadge", () => {
  it("outlines the kind in its own colour", () => {
    const { unmount } = render(<PolicyKindBadge kind=" 理财 " />);
    const badge = screen.getByText("理财");
    expect(badge).toHaveClass("border");
    for (const token of outlineColorClass("理财").split(" ")) {
      expect(badge).toHaveClass(token);
    }
    unmount();
    render(<PolicyKindBadge kind="" />);
    expect(screen.getByText("-")).toBeVisible();
  });
});
