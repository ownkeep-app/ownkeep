import { describe, expect, it } from "vitest";

import { policyFixture } from "@/test/insurance";
import {
  coverageEnd,
  earliestPayout,
  effectiveStatus,
  insuranceStats,
  isPolicyEnded,
  oneYearAfter,
  paymentDates,
  paidPercent,
  paymentProgress,
  payoutDates,
  payoutOutlook,
  resolvePolicyTime,
  resolveTimeForDisplay,
  summarizePolicy,
  toBaseCurrency,
  todayKey,
  upcomingPayments,
} from "./schedule";
import type { PayoutPlan } from "./types";

const TODAY = "2026-11-30";
const fx = { baseCurrency: "CNY", rates: { USD: 7 } };

const plan = (overrides: Partial<PayoutPlan> = {}): PayoutPlan => ({
  id: "plan-1",
  start: { date: "2027-01-01", age: null },
  frequency: "monthly",
  amount: 2000,
  times: null,
  note: "",
  ...overrides,
});

describe("dates", () => {
  it("formats today and the end of the one-year window", () => {
    expect(todayKey(new Date(2026, 10, 30, 23, 0))).toBe("2026-11-30");
    expect(oneYearAfter("2026-11-30")).toBe("2027-11-30");
  });

  it("resolves a date, or an age through the birth date", () => {
    expect(resolvePolicyTime({ date: "2040-01-01", age: 60 }, undefined)).toBe(
      "2040-01-01",
    );
    expect(resolvePolicyTime({ date: null, age: 18 }, "2009-03-15")).toBe(
      "2027-03-15",
    );
    expect(resolvePolicyTime({ date: null, age: 18 }, undefined)).toBeNull();
    expect(resolvePolicyTime({ date: null, age: 18 }, "bad")).toBeNull();
    expect(
      resolvePolicyTime({ date: null, age: null }, "2009-03-15"),
    ).toBeNull();
    expect(
      resolveTimeForDisplay({ date: null, age: 18 }, "2009-03-15"),
    ).toEqual({ date: "2027-03-15", age: 18 });
    expect(
      resolveTimeForDisplay({ date: "2030-01-01", age: 5 }, undefined),
    ).toEqual({ date: "2030-01-01", age: null });
  });
});

describe("paymentDates", () => {
  it("lists yearly, monthly and single schedules", () => {
    expect(paymentDates(policyFixture({ paymentYears: 3 }), TODAY)).toEqual([
      "2020-03-01",
      "2021-03-01",
      "2022-03-01",
    ]);
    expect(
      paymentDates(
        policyFixture({ paymentFrequency: "monthly", paymentYears: 1 }),
        TODAY,
      ),
    ).toHaveLength(12);
    expect(
      paymentDates(
        policyFixture({ paymentFrequency: "single", paymentYears: 9 }),
        TODAY,
      ),
    ).toEqual(["2020-03-01"]);
  });

  it("stops at paymentsStoppedOn and handles leap days and bad dates", () => {
    expect(
      paymentDates(policyFixture({ paymentsStoppedOn: "2022-01-01" }), TODAY),
    ).toEqual(["2020-03-01", "2021-03-01"]);
    expect(
      paymentDates(
        policyFixture({ firstPaymentDate: "2024-02-29", paymentYears: 2 }),
        TODAY,
      ),
    ).toEqual(["2024-02-29", "2025-02-28"]);
    expect(
      paymentDates(policyFixture({ firstPaymentDate: "" }), TODAY),
    ).toEqual([]);
  });
});

describe("progress and status", () => {
  it("counts paid and upcoming premiums for an active policy", () => {
    const progress = paymentProgress(policyFixture(), TODAY, {});
    expect(progress.paidCount).toBe(7);
    expect(progress.upcomingDates).toEqual([
      "2027-03-01",
      "2028-03-01",
      "2029-03-01",
    ]);
    expect(progress.totalCount).toBe(10);
    expect(progress.paidAmount).toBe(7000);
    expect(progress.remainingAmount).toBe(3000);
    expect(progress.nextPaymentDate).toBe("2027-03-01");
    expect(paidPercent(progress)).toBe(70);
    expect(
      paidPercent(
        paymentProgress(policyFixture({ firstPaymentDate: "" }), TODAY, {}),
      ),
    ).toBe(0);
    expect(
      paidPercent(
        paymentProgress(policyFixture({ paymentYears: 3 }), TODAY, {}),
      ),
    ).toBe(100);
    expect(effectiveStatus(policyFixture(), TODAY, {})).toBe("active");
  });

  it("treats a premium due today as still to pay", () => {
    const progress = paymentProgress(
      policyFixture({ firstPaymentDate: "2026-11-30" }),
      TODAY,
      {},
    );
    expect(progress.nextPaymentDate).toBe("2026-11-30");
  });

  it("stops upcoming premiums when marked paid up or ended", () => {
    const paidUp = policyFixture({ status: "paidUp" });
    expect(paymentProgress(paidUp, TODAY, {}).upcomingDates).toEqual([]);
    expect(paymentProgress(paidUp, TODAY, {}).totalCount).toBe(7);
    expect(effectiveStatus(paidUp, TODAY, {})).toBe("paidUp");

    const claimed = policyFixture({ status: "claimed" });
    expect(isPolicyEnded(claimed, TODAY, {})).toBe(true);
    expect(effectiveStatus(claimed, TODAY, {})).toBe("claimed");
    expect(paymentProgress(claimed, TODAY, {}).nextPaymentDate).toBeNull();
  });

  it("expires a policy once its cover ran out, by date or by age", () => {
    const byDate = policyFixture({
      coverageUntil: { date: "2025-01-01", age: null },
    });
    expect(effectiveStatus(byDate, TODAY, {})).toBe("expired");
    const byAge = policyFixture({ coverageUntil: { date: null, age: 20 } });
    expect(effectiveStatus(byAge, TODAY, { Sam: "2000-01-01" })).toBe(
      "expired",
    );
    expect(effectiveStatus(byAge, TODAY, {})).toBe("active");
  });

  it("derives paid up once the schedule has run out", () => {
    expect(effectiveStatus(policyFixture({ paymentYears: 2 }), TODAY, {})).toBe(
      "paidUp",
    );
  });

  it("summarizes a policy", () => {
    const summary = summarizePolicy(
      policyFixture({ status: "surrendered", payouts: [plan()] }),
      TODAY,
      {},
    );
    expect(summary.inactive).toBe(true);
    expect(summary.earliestPayout).toEqual({ date: "2027-01-01", age: null });
  });
});

describe("payouts", () => {
  it("lists payout days within a range", () => {
    expect(
      payoutDates(plan({ frequency: "once" }), "2027-01-01", "2026-12-31"),
    ).toEqual([]);
    expect(
      payoutDates(plan({ frequency: "once" }), "2027-01-01", "2027-12-31"),
    ).toEqual(["2027-01-01"]);
    expect(payoutDates(plan({ times: 2 }), "2027-01-01", "2030-01-01")).toEqual(
      ["2027-01-01", "2027-02-01"],
    );
    expect(
      payoutDates(plan({ frequency: "yearly" }), "2027-01-01", "2029-06-01"),
    ).toEqual(["2027-01-01", "2028-01-01", "2029-01-01"]);
  });

  it("finds the earliest payout by date, then by age", () => {
    const policy = policyFixture({
      payouts: [
        plan({ id: "a", start: { date: null, age: 60 } }),
        plan({ id: "b", start: { date: null, age: 40 } }),
      ],
    });
    expect(earliestPayout(policy, {})).toEqual({ date: null, age: 40 });
    expect(earliestPayout(policy, { Sam: "2000-05-01" })).toEqual({
      date: "2040-05-01",
      age: 40,
    });
    expect(earliestPayout(policyFixture(), {})).toBeNull();
    expect(
      earliestPayout(
        policyFixture({
          payouts: [plan({ start: { date: null, age: null } })],
        }),
        {},
      ),
    ).toBeNull();
  });

  it("builds the one-year payout outlook", () => {
    const policies = [
      policyFixture({
        id: "starts",
        payouts: [plan()],
      }),
      policyFixture({
        id: "continues",
        payouts: [plan({ id: "c", start: { date: "2020-01-15", age: null } })],
      }),
      policyFixture({
        id: "once",
        payouts: [
          plan({
            id: "o",
            frequency: "once",
            start: { date: "2027-06-01", age: null },
          }),
          plan({
            id: "far",
            frequency: "once",
            start: { date: "2040-01-01", age: null },
          }),
          plan({ id: "aged", start: { date: null, age: 60 } }),
        ],
      }),
      policyFixture({ id: "ended", status: "claimed", payouts: [plan()] }),
    ];
    const outlook = payoutOutlook(policies, TODAY, {});
    expect(
      outlook.upcoming.map((item) => [item.policy.id, item.kind, item.date]),
    ).toEqual([
      ["continues", "continues", "2026-12-15"],
      ["starts", "starts", "2027-01-01"],
      ["once", "once", "2027-06-01"],
    ]);
    expect(outlook.undated.map((item) => item.plan.id)).toEqual(["aged"]);
  });

  it("lists premiums due in the next year, soonest first", () => {
    const payments = upcomingPayments(
      [
        policyFixture({ id: "a", firstPaymentDate: "2020-05-01" }),
        policyFixture({ id: "b", firstPaymentDate: "2020-01-10" }),
      ],
      TODAY,
      {},
    );
    expect(
      payments.map((payment) => [payment.policy.id, payment.date]),
    ).toEqual([
      ["b", "2027-01-10"],
      ["a", "2027-05-01"],
    ]);
  });
});

describe("insuranceStats", () => {
  it("converts currencies and skips those without a rate", () => {
    expect(toBaseCurrency(10, "cny", fx)).toBe(10);
    expect(toBaseCurrency(10, "USD", fx)).toBe(70);
    expect(toBaseCurrency(10, "EUR", fx)).toBeNull();
  });

  it("totals premiums paid, still to pay, by year, company and person", () => {
    const stats = insuranceStats(
      [
        policyFixture({ id: "a", paymentYears: 8 }),
        policyFixture({
          id: "b",
          company: "",
          insured: "",
          currency: "USD",
          premium: 100,
          paymentYears: 1,
          firstPaymentDate: "2026-12-01",
        }),
        policyFixture({ id: "c", currency: "EUR" }),
      ],
      TODAY,
      {},
      fx,
    );
    expect(stats.currency).toBe("CNY");
    expect(stats.paidTotal).toBe(7000);
    expect(stats.remainingTotal).toBe(1000 + 700);
    expect(stats.nextYearTotal).toBe(1000 + 700);
    expect(stats.missingCurrencies).toEqual(["EUR"]);
    expect(stats.byYear[0]).toEqual({ year: 2020, paid: 1000, planned: 0 });
    expect(stats.byYear.find((year) => year.year === 2026)).toEqual({
      year: 2026,
      paid: 1000,
      planned: 700,
    });
    expect(stats.byCompany).toEqual([
      { name: "Acme Life", amount: 7000 },
      { name: "-", amount: 0 },
    ]);
    expect(stats.byInsured.map((total) => total.name)).toEqual(["Sam", "-"]);
  });

  it("orders equal totals by name", () => {
    const stats = insuranceStats(
      [
        policyFixture({ id: "a", company: "Zeta" }),
        policyFixture({ id: "b", company: "Alpha" }),
      ],
      TODAY,
      {},
      fx,
    );
    expect(stats.byCompany.map((total) => total.name)).toEqual([
      "Alpha",
      "Zeta",
    ]);
  });
});

describe("renewing policies", () => {
  // Bought on a one-year term in 2023 and renewed every year since.
  const renewing = (overrides: Parameters<typeof policyFixture>[0] = {}) =>
    policyFixture({
      renewal: "auto",
      paymentYears: 1,
      firstPaymentDate: "2023-12-15",
      coverageUntil: { date: "2024-12-14", age: null },
      ...overrides,
    });

  it("schedules through the next premium, ignoring the years and cover end", () => {
    expect(paymentDates(renewing(), TODAY)).toEqual([
      "2023-12-15",
      "2024-12-15",
      "2025-12-15",
      "2026-12-15",
    ]);
    const progress = paymentProgress(renewing(), TODAY, {});
    expect(progress.paidCount).toBe(3);
    expect(progress.upcomingDates).toEqual(["2026-12-15"]);
    expect(progress.remainingAmount).toBe(1000);
    expect(effectiveStatus(renewing(), TODAY, {})).toBe("active");
    expect(isPolicyEnded(renewing(), TODAY, {})).toBe(false);
    expect(coverageEnd(renewing(), TODAY, {})).toBeNull();
    expect(summarizePolicy(renewing(), TODAY, {}).coverageUntil).toEqual({
      date: null,
      age: null,
    });
    expect(
      paymentDates(
        renewing({ renewal: "manual", paymentFrequency: "monthly" }),
        "2024-02-01",
      ),
    ).toEqual(["2023-12-15", "2024-01-15", "2024-02-15"]);
  });

  it("lists the renewal in the next 12 months", () => {
    expect(
      upcomingPayments([renewing()], TODAY, {}).map((due) => due.date),
    ).toEqual(["2026-12-15"]);
  });

  it("covers through the last period once renewal stops", () => {
    const stopped = renewing({ paymentsStoppedOn: "2025-12-01" });
    expect(coverageEnd(stopped, TODAY, {})).toBe("2025-12-14");
    expect(isPolicyEnded(stopped, TODAY, {})).toBe(true);
    expect(effectiveStatus(stopped, TODAY, {})).toBe("expired");
    expect(summarizePolicy(stopped, TODAY, {}).coverageUntil).toEqual({
      date: "2025-12-14",
      age: null,
    });
    const stillCovered = renewing({ paymentsStoppedOn: "2026-12-01" });
    expect(isPolicyEnded(stillCovered, TODAY, {})).toBe(false);
    expect(
      coverageEnd(renewing({ paymentsStoppedOn: "2023-01-01" }), TODAY, {}),
    ).toBeNull();
  });
});
