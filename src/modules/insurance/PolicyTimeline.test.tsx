import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { TooltipProvider } from "@/components/ui/tooltip";
import { policyFixture } from "@/test/insurance";
import { PolicyTimelineCell, TimelineAxis } from "./PolicyTimeline";
import { summarizePolicy } from "./schedule";
import { policyTimeline, timelineScale } from "./timeline";
import type { InsurancePolicy } from "./types";

const TODAY = "2026-11-30";

function renderCell(overrides: Partial<InsurancePolicy> = {}) {
  const summary = summarizePolicy(policyFixture(overrides), TODAY, {});
  const timeline = policyTimeline(summary, TODAY);
  const scale = timelineScale(timeline ? [timeline] : [], TODAY);
  render(
    <TooltipProvider delayDuration={0}>
      <PolicyTimelineCell
        scale={scale}
        summary={summary}
        timeline={timeline}
        today={TODAY}
      />
    </TooltipProvider>,
  );
}

describe("PolicyTimelineCell", () => {
  it("shows the paid count and lifelong cover, with a quiet next premium far off", () => {
    renderCell();
    expect(screen.getByText("7/10")).toBeVisible();
    expect(screen.getByText("For life")).toBeVisible();
    expect(screen.queryByText(/in \d+ days/)).not.toBeInTheDocument();
    const timeline = screen.getByTestId("policy-timeline");
    expect(timeline.querySelector(".border-foreground")).not.toBeNull();
    expect(timeline.querySelector(".border-dashed")).not.toBeNull();
  });

  it("flags a premium due soon in amber", () => {
    renderCell({ firstPaymentDate: "2020-12-15" });
    expect(screen.getByText("· in 15 days")).toHaveClass("text-amber-700");
    expect(
      screen.getByTestId("policy-timeline").querySelector(".border-amber-500"),
    ).not.toBeNull();
  });

  it("says today when the premium is due today", () => {
    renderCell({ firstPaymentDate: "2020-11-30" });
    expect(screen.getByText("· Today")).toBeVisible();
  });

  it("ends dated cover at its year and marks the first payout", () => {
    renderCell({
      paymentYears: 3,
      coverageUntil: { date: "2040-03-01", age: null },
      payouts: [
        {
          id: "plan",
          start: { date: "2040-03-01", age: null },
          frequency: "once",
          amount: 1,
          times: null,
          note: "",
        },
      ],
    });
    expect(screen.getByText("Paid up")).toHaveClass("text-emerald-700");
    expect(screen.getByText("2040")).toBeVisible();
    const timeline = screen.getByTestId("policy-timeline");
    expect(timeline.querySelector(".border-dashed")).toBeNull();
    expect(timeline.querySelector(".bg-emerald-500")).not.toBeNull();
    expect(timeline).toHaveAccessibleName(
      expect.stringContaining("Covered until: Mar 1, 2040"),
    );
  });

  it("shows exact days in a tooltip on focus", async () => {
    renderCell();
    act(() => screen.getByTestId("policy-timeline").focus());
    expect(await screen.findAllByText("Lifetime Care")).not.toHaveLength(0);
    for (const text of [
      "Mar 1, 2020",
      "7/10 · 70%",
      "Mar 1, 2027 · in 91 days",
      "Payments end",
      "Mar 1, 2030",
    ]) {
      expect(screen.getAllByText(text)).not.toHaveLength(0);
    }
  });

  it("shows a dash without a first premium", () => {
    renderCell({ firstPaymentDate: "" });
    expect(screen.getByText("-")).toBeVisible();
  });

  it("counts a renewing policy's premiums and names its renewal", async () => {
    renderCell({
      renewal: "manual",
      paymentYears: 1,
      firstPaymentDate: "2024-12-15",
    });
    expect(screen.getByText("2 paid")).toBeVisible();
    expect(screen.getByText("Renews by hand")).toBeVisible();
    act(() => screen.getByTestId("policy-timeline").focus());
    expect(await screen.findAllByText("Lifetime Care")).not.toHaveLength(0);
    expect(screen.queryByText("Payments end")).not.toBeInTheDocument();
    expect(screen.queryByText(/%/)).not.toBeInTheDocument();
  });
});

describe("TimelineAxis", () => {
  const scaleFor = (overrides: Partial<InsurancePolicy>) => {
    const summary = summarizePolicy(policyFixture(overrides), TODAY, {});
    return timelineScale([policyTimeline(summary, TODAY)!], TODAY);
  };

  it("labels round years and today, dropping a year that would crowd today", () => {
    render(
      <TimelineAxis
        scale={scaleFor({
          firstPaymentDate: "1985-03-01",
          coverageUntil: { date: "2035-06-01", age: null },
        })}
        today={TODAY}
      />,
    );
    expect(screen.getByText("1990")).toBeVisible();
    expect(screen.getByText("2020")).toBeVisible();
    expect(screen.queryByText("2030")).not.toBeInTheDocument();
    expect(screen.getByText("Today")).toBeVisible();
    expect(screen.queryByText("For life")).not.toBeInTheDocument();
  });

  it("labels the lifelong end when some cover is for life", () => {
    render(<TimelineAxis scale={scaleFor({})} today={TODAY} />);
    expect(screen.getByText("For life")).toBeVisible();
  });
});
