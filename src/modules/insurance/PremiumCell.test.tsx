import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { policyFixture } from "@/test/insurance";
import { PremiumCell } from "./PremiumCell";
import { summarizePolicy } from "./schedule";
import type { InsurancePolicy } from "./types";

const TODAY = "2026-11-30";

function renderCell(overrides: Partial<InsurancePolicy> = {}) {
  const summary = summarizePolicy(policyFixture(overrides), TODAY, {});
  render(
    <TooltipProvider delayDuration={0}>
      <PremiumCell summary={summary} />
    </TooltipProvider>,
  );
  return screen.getByTestId("policy-premium");
}

const barWidths = (cell: HTMLElement) =>
  [...cell.querySelectorAll<HTMLElement>("span[style]")].map(
    (bar) => bar.style.width,
  );

describe("PremiumCell", () => {
  it("shows the premium per payment and leaves the amounts to the tooltip", () => {
    const cell = renderCell();
    expect(screen.getByText("CN¥1,000")).toBeVisible();
    // How often it's paid is only in the tooltip.
    expect(screen.queryByText("Yearly")).not.toBeInTheDocument();
    expect(cell).toHaveAccessibleName(
      expect.stringContaining("Yearly premium: CN¥1,000"),
    );
    expect(screen.queryByText(/CN¥7,000/)).not.toBeInTheDocument();
    expect(cell).toHaveAccessibleName(
      expect.stringContaining("Paid so far: CN¥7,000 (7 × CN¥1,000)"),
    );
    // A 3px track across the whole cell bottom; 70% of the schedule is paid.
    expect(cell.querySelector('[aria-hidden="true"]')).toHaveClass(
      "absolute",
      "inset-x-0",
      "-bottom-px",
      "h-[3px]",
    );
    expect(barWidths(cell)).toEqual(["70%"]);
  });

  it("reports nothing left to pay once the schedule is done", () => {
    const cell = renderCell({ paymentYears: 3 });
    expect(cell).toHaveAccessibleName(
      expect.stringContaining("Still to pay: CN¥0;"),
    );
  });

  it("fills the bar once the schedule is paid", () => {
    expect(barWidths(renderCell({ paymentYears: 3 }))).toEqual(["100%"]);
  });

  it("draws an empty bar for a schedule with nothing in it", () => {
    expect(barWidths(renderCell({ paymentYears: 0 }))).toEqual(["0%"]);
  });

  it("shows the exact amounts in a tooltip on focus", async () => {
    const cell = renderCell({ paymentFrequency: "monthly", paymentYears: 1 });
    act(() => cell.focus());
    expect(await screen.findAllByText("Monthly premium")).not.toHaveLength(0);
    for (const text of ["Paid so far", "Still to pay", "Total premiums"]) {
      expect(screen.getAllByText(text)).not.toHaveLength(0);
    }
    expect(screen.getAllByText("CN¥12,000")).not.toHaveLength(0);
  });
});
