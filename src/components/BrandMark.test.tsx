import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { BrandMark } from "./BrandMark";

describe("BrandMark", () => {
  it("gives every mark its own gradient, so two on one page both paint", () => {
    const { container } = render(
      <>
        <BrandMark className="h-6 w-6" />
        <BrandMark />
      </>,
    );
    const [first, second] = [...container.querySelectorAll("svg")];
    expect(first).toHaveClass("h-6");
    expect(first).toHaveAttribute("aria-hidden");
    const ids = [...container.querySelectorAll("linearGradient")].map(
      (gradient) => gradient.id,
    );
    expect(new Set(ids).size).toBe(2);
    expect(first.querySelector("path")).toHaveAttribute(
      "stroke",
      `url(#${ids[0]})`,
    );
    expect(second.querySelector("path")).toHaveAttribute(
      "stroke",
      `url(#${ids[1]})`,
    );
  });
});
