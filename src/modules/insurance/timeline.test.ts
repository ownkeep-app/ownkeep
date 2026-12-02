import dayjs from "dayjs";
import { describe, expect, it } from "vitest";

import { policyFixture } from "@/test/insurance";
import { summarizePolicy } from "./schedule";
import {
  axisYears,
  OPEN_END_START,
  policyTimeline,
  positionOf,
  timelineScale,
  type PolicyTimeline,
} from "./timeline";
import type { InsurancePolicy } from "./types";

const TODAY = "2026-11-30";

function timelineOf(overrides: Partial<InsurancePolicy>, birthDates = {}) {
  return policyTimeline(
    summarizePolicy(policyFixture(overrides), TODAY, birthDates),
    TODAY,
  );
}

function timeline(overrides: Partial<PolicyTimeline>): PolicyTimeline {
  return {
    start: "2020-03-01",
    paidUntil: "2027-03-01",
    paymentEnd: "2030-03-01",
    nextPayment: "2027-03-01",
    dueInDays: 91,
    coverageEnd: "2040-03-01",
    payout: null,
    ...overrides,
  };
}

describe("policyTimeline", () => {
  it("places a yearly policy's paid and remaining premiums", () => {
    expect(timelineOf({})).toEqual({
      start: "2020-03-01",
      paidUntil: "2027-03-01",
      paymentEnd: "2030-03-01",
      nextPayment: "2027-03-01",
      dueInDays: 91,
      coverageEnd: null,
      payout: null,
    });
  });

  it("counts monthly premiums in months", () => {
    expect(
      timelineOf({
        paymentFrequency: "monthly",
        paymentYears: 1,
        firstPaymentDate: "2026-01-15",
      }),
    ).toMatchObject({
      paidUntil: "2026-12-15",
      paymentEnd: "2027-01-15",
      nextPayment: "2026-12-15",
      dueInDays: 15,
    });
  });

  it("ends paying where the premiums stopped", () => {
    expect(timelineOf({ paymentsStoppedOn: "2023-06-01" })).toMatchObject({
      paidUntil: "2024-03-01",
      paymentEnd: "2024-03-01",
      nextPayment: null,
      dueInDays: null,
    });
  });

  it("takes cover end and first payout once ages resolve to dates", () => {
    expect(
      timelineOf(
        {
          coverageUntil: { date: null, age: 80 },
          payouts: [
            {
              id: "plan",
              start: { date: null, age: 60 },
              frequency: "once",
              amount: 1,
              times: null,
              note: "",
            },
          ],
        },
        { Sam: "1990-05-01" },
      ),
    ).toMatchObject({ coverageEnd: "2070-05-01", payout: "2050-05-01" });
  });

  it("has nothing to show without a valid first premium", () => {
    expect(timelineOf({ firstPaymentDate: "" })).toBeNull();
  });
});

describe("timelineScale", () => {
  it("spans whole years from the first premium to the latest known day", () => {
    const scale = timelineScale(
      [timeline({ payout: "2045-06-01" }), timeline({ start: "2015-05-24" })],
      TODAY,
    );
    expect(scale).toEqual({
      from: dayjs("2015-01-01").valueOf(),
      to: dayjs("2046-01-01").valueOf(),
      openEnded: false,
    });
  });

  it("reaches today and leaves room for lifelong cover", () => {
    const scale = timelineScale(
      [
        timeline({
          start: "2021-01-01",
          paymentEnd: "2022-01-01",
          coverageEnd: null,
        }),
      ],
      TODAY,
    );
    expect(scale.to).toBe(dayjs("2027-01-01").valueOf());
    expect(scale.openEnded).toBe(true);
  });
});

describe("positionOf", () => {
  const closed = {
    from: dayjs("2020-01-01").valueOf(),
    to: dayjs("2030-01-01").valueOf(),
    openEnded: false,
  };

  it("maps days onto the whole axis", () => {
    expect(positionOf(closed, "2020-01-01")).toBe(0);
    expect(positionOf(closed, "2030-01-01")).toBe(100);
    expect(positionOf(closed, "2025-01-01")).toBeCloseTo(50, 0);
  });

  it("keeps days inside the axis", () => {
    expect(positionOf(closed, "2010-01-01")).toBe(0);
    expect(positionOf(closed, "2040-01-01")).toBe(100);
  });

  it("puts lifelong cover at the open end, past every dated day", () => {
    const open = { ...closed, openEnded: true };
    expect(positionOf(open, "2030-01-01")).toBe(OPEN_END_START);
    expect(positionOf(open, null)).toBe(100);
  });
});

describe("axisYears", () => {
  const scale = (from: number, to: number) => ({
    from: dayjs(`${from}-01-01`).valueOf(),
    to: dayjs(`${to}-01-01`).valueOf(),
    openEnded: false,
  });

  it("ticks every decade on a long axis", () => {
    expect(axisYears(scale(2015, 2067))).toEqual([
      2020, 2030, 2040, 2050, 2060,
    ]);
  });

  it("ticks every five years on a short one, never at its edges", () => {
    expect(axisYears(scale(2020, 2035))).toEqual([2025, 2030]);
  });
});
