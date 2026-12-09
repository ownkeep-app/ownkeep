import { describe, expect, it } from "vitest";

import { policyFixture } from "@/test/insurance";
import { policyFacts, policyLists, reportGroups } from "./report";
import { summarizePolicy } from "./schedule";
import type { InsurancePolicy } from "./types";

const TODAY = "2026-11-30";
const summary = (overrides: Partial<InsurancePolicy> = {}) =>
  summarizePolicy(policyFixture(overrides), TODAY, {});

describe("reportGroups", () => {
  it("groups by insured A–Z with the unnamed last, in force first, then by name", () => {
    const groups = reportGroups([
      summary({ id: "1", name: "Zeta", insured: "Sam" }),
      summary({ id: "2", name: "Old", insured: "Sam", status: "expired" }),
      summary({ id: "3", name: "Alpha", insured: " Sam " }),
      summary({ id: "4", name: "Nobody's", insured: "" }),
      summary({ id: "5", name: "Kid plan", insured: "Lily" }),
    ]);
    expect(groups.map((group) => group.insured)).toEqual(["Lily", "Sam", ""]);
    expect(groups[1].summaries.map((item) => item.policy.name)).toEqual([
      "Alpha",
      "Zeta",
      "Old",
    ]);
  });
});

describe("policyFacts", () => {
  const values = (overrides: Partial<InsurancePolicy>) =>
    Object.fromEntries(
      policyFacts(summary(overrides)).map((fact) => [fact.label, fact.value]),
    );

  it("lists what the policy holds in reading order and drops blanks", () => {
    const facts = values({
      beneficiary: "",
      channel: "银行",
      guaranteedRate: 3.5,
      surrenderValue: 1200,
      surrenderValueDate: "2026-10-01",
      eContract: { type: "link", url: "https://example.com/p" },
      attachments: [
        { id: "a", name: "chat.png", dataUrl: "data:," },
        { id: "b", name: "plan.pdf", dataUrl: "data:," },
      ],
    });
    expect(Object.keys(facts)[0]).toBe("Policy number");
    expect(facts).toMatchObject({
      Type: "Critical illness · 消费",
      "Payment plan": "Yearly, 10 years",
      Paid: "7 of 10 paid, 3 to go",
      "Next premium": "Mar 1, 2027",
      "Covered until": "For life",
      "Bought via": "银行",
      "E-contract": "https://example.com/p",
      Attachments: "chat.png, plan.pdf",
    });
    expect(facts["Surrender value now"]).toMatch(/1,200.*Oct 1, 2026/);
    expect(facts).not.toHaveProperty("Beneficiary");
    expect(facts).not.toHaveProperty("First payout");
    expect(facts).not.toHaveProperty("Payments stopped on");
  });

  it("names a contract file, and leaves out what an ended policy no longer has", () => {
    const facts = values({
      status: "surrendered",
      paymentsStoppedOn: "2023-01-01",
      firstPaymentDate: "",
      surrenderValue: 900,
      eContract: {
        type: "file",
        file: { id: "f", name: "contract.pdf", dataUrl: "data:," },
      },
    });
    expect(facts["E-contract"]).toBe("contract.pdf");
    expect(facts["Surrender value now"]).toMatch(/900$/);
    expect(facts).not.toHaveProperty("Next premium");
    expect(facts).not.toHaveProperty("First payment");
    expect(facts).not.toHaveProperty("Still to pay");
  });

  it("describes a renewing policy", () => {
    const facts = values({
      renewal: "auto",
      paymentYears: 1,
      firstPaymentDate: "2024-12-15",
    });
    expect(facts["Payment plan"]).toBe("Yearly · Auto-renew (auto-debit)");
    expect(facts.Paid).toBe("2 paid, renews each period");
    expect(facts["Covered until"]).toBe("Auto-renews");
  });
});

describe("policyLists", () => {
  it("prints payouts, cash values and claims, dating ages from the birthday", () => {
    const lists = policyLists(
      summary({
        payouts: [
          {
            id: "p",
            start: { date: null, age: 60 },
            frequency: "monthly",
            amount: 2000,
            times: null,
            note: "pension",
          },
        ],
        cashValues: [
          { id: "c", at: { date: null, age: 20 }, amount: 900, note: "" },
        ],
        claims: [
          { id: "k", date: "2025-05-01", amount: 300, description: "Clinic" },
        ],
      }),
      "1990-06-01",
    );
    expect(lists.map((list) => list.label)).toEqual([
      "Payouts",
      "Cash value at each stage",
      "Claims (1)",
    ]);
    expect(lists[0].rows[0]).toMatchObject({
      when: "Jun 1, 2050 (age 60)",
      note: "pension",
    });
    expect(lists[0].rows[0].what).toMatch(/2,000 a month/);
    expect(lists[1].rows[0].when).toBe("Jun 1, 2010 (age 20)");
    expect(lists[2].rows[0]).toMatchObject({
      when: "May 1, 2025",
      note: "Clinic",
    });
    expect(policyLists(summary(), undefined)).toEqual([]);
  });
});
