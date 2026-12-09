import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { policyFixture } from "@/test/insurance";
import { PolicyReport } from "./PolicyReport";
import { insuranceStats, summarizePolicy, upcomingPayments } from "./schedule";

const TODAY = "2026-11-30";
const fx = { baseCurrency: "CNY", rates: {} };

function renderReport(policies: ReturnType<typeof policyFixture>[]) {
  render(
    <PolicyReport
      birthDates={{ Sam: "1990-06-01" }}
      stats={insuranceStats(policies, TODAY, {}, fx)}
      summaries={policies.map((policy) => summarizePolicy(policy, TODAY, {}))}
      today={TODAY}
      upcoming={upcomingPayments(policies, TODAY, {})}
    />,
  );
  return screen.getByTestId("policy-report");
}

describe("PolicyReport", () => {
  it("prints totals, the overview, the next year's premiums and each policy by person", () => {
    const report = renderReport([
      policyFixture({
        notes: "Keep the receipt",
        coverage: "Cancer and stroke",
      }),
      policyFixture({
        id: "p2",
        name: "Old Accident",
        insured: "",
        status: "expired",
        currency: "USD",
      }),
    ]);
    expect(report).toHaveClass("print-report");
    // Branded: the mark and name in the header, the website in header and footer.
    expect(within(report).getByText("OwnKeep")).toBeInTheDocument();
    expect(within(report).getAllByText(/ownkeep\.app/)).toHaveLength(2);
    expect(
      within(report).getByText("Made with OwnKeep · ownkeep.app"),
    ).toBeInTheDocument();
    expect(report.querySelectorAll("svg linearGradient")).toHaveLength(2);
    expect(within(report).getByText("Insurance summary")).toBeInTheDocument();
    expect(
      within(report).getByText(
        /Exported Nov 30, 2026 · 2 policies · 1 in force/,
      ),
    ).toBeInTheDocument();
    expect(within(report).getByText("1 in force / 2")).toBeInTheDocument();
    expect(within(report).getByText(/No FX rate for USD/)).toBeInTheDocument();
    // Overview: the ended policy is muted.
    const ended = within(report).getAllByText("Old Accident")[0].closest("tr")!;
    expect(ended).toHaveClass("text-neutral-400");
    // Status reads as a coloured pill: green while paying, grey once ended.
    expect(within(ended).getByText("Expired")).toHaveClass("bg-neutral-100");
    expect(within(report).getByText("Total")).toBeInTheDocument();
    expect(within(report).getByText("Insured: Sam")).toBeInTheDocument();
    expect(within(report).getByText("No insured person")).toBeInTheDocument();
    expect(within(report).getAllByTestId("policy-report-card")).toHaveLength(2);
    expect(within(report).getByText("Keep the receipt")).toBeInTheDocument();
    expect(within(report).getByText("Cancer and stroke")).toBeInTheDocument();
  });

  it("says when nothing is due in the next year", () => {
    const report = renderReport([
      policyFixture({ status: "surrendered", notes: "", coverage: "" }),
    ]);
    expect(
      within(report).getByText(/No premiums due in the next 12 months/),
    ).toBeInTheDocument();
    expect(within(report).queryByText("Total")).not.toBeInTheDocument();
  });
});
