import { describe, expect, it } from "vitest";

import { parseCsv } from "@/lib/csv";
import { policyFixture } from "@/test/insurance";
import { insuranceCsv, insuranceCsvFileName } from "./export";

const TODAY = "2026-11-30";

/** The exported table as header → value records, one per policy. */
function exported(...policies: Parameters<typeof insuranceCsv>[0]) {
  const [header, ...rows] = parseCsv(
    insuranceCsv(policies, TODAY, { Sam: "1990-06-01" }),
  );
  return rows.map((row) =>
    Object.fromEntries(header.map((name, index) => [name, row[index]])),
  );
}

describe("insuranceCsv", () => {
  it("writes stored and derived fields with plain dates and amounts", () => {
    const [row] = exported(
      policyFixture({
        coverageUntil: { date: null, age: 80 },
        guaranteedRate: 3.5,
        surrenderValue: 1200,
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
          {
            id: "c",
            at: { date: "2030-01-01", age: null },
            amount: 900,
            note: "",
          },
        ],
        claims: [
          { id: "k", date: "2025-05-01", amount: 300, description: "Clinic" },
        ],
        eContract: { type: "link", url: "https://example.com/p.pdf" },
        attachments: [
          { id: "a", name: "chat.png", dataUrl: "data:image/png;base64," },
          {
            id: "b",
            name: "plan.pdf",
            dataUrl: "data:application/pdf;base64,",
          },
        ],
        notes: 'Line one, "two"\nthree',
      }),
    );
    expect(row).toMatchObject({
      "Plan name": "Lifetime Care",
      "Policy number": "P-001",
      Status: "Paying",
      Premium: "1000",
      "Years to pay": "10",
      Renewal: "Fixed payment term",
      "First payment": "2020-03-01",
      "Premiums paid": "7",
      "Paid so far": "7000",
      "Still to pay": "3000",
      "Next premium": "2027-03-01",
      "Covered until": "2070-06-01 (age 80)",
      "First payout": "2050-06-01 (age 60)",
      "Surrender value now": "1200",
      Notes: 'Line one, "two"\nthree',
    });
    const cell = (prefix: string) =>
      Object.entries(row).find(([name]) => name.startsWith(prefix))?.[1];
    expect(cell("Payouts")).toMatch(
      /^2050-06-01 \(age 60\) .*2,000.* \(pension\)$/,
    );
    expect(cell("Cash value")).toBe("2030-01-01: 900");
    expect(cell("Claims")).toBe("2025-05-01: 300 (Clinic)");
    expect(cell("E-contract")).toBe("https://example.com/p.pdf");
    expect(cell("Attachments")).toBe("chat.png; plan.pdf");
  });

  it("describes open cover and renewal, and names a contract file", () => {
    const [lifelong, renewing, empty] = exported(
      policyFixture({
        eContract: {
          type: "file",
          file: { id: "f", name: "contract.pdf", dataUrl: "data:," },
        },
      }),
      policyFixture({
        id: "r",
        renewal: "auto",
        paymentYears: 1,
        firstPaymentDate: "2025-12-15",
      }),
      policyFixture({
        id: "e",
        insured: "Nobody",
        coverageUntil: { date: null, age: 70 },
        payouts: [],
      }),
    );
    const cover = "Covered until";
    expect(lifelong[cover]).toBe("For life");
    expect(lifelong["E-contract"]).toBe("contract.pdf");
    expect(renewing[cover]).toBe("Auto-renews");
    expect(renewing["Years to pay"]).toBe("");
    expect(renewing.Renewal).toBe("Auto-renew (auto-debit)");
    expect(renewing["Next premium"]).toBe("2026-12-15");
    expect(empty[cover]).toBe("At 70");
    expect(empty["First payout"]).toBe("");
    expect(empty["E-contract"]).toBe("");
  });

  it("writes just the header row without policies, and names the file by day", () => {
    expect(parseCsv(insuranceCsv([], TODAY, {}))).toHaveLength(1);
    expect(insuranceCsvFileName(TODAY)).toBe(
      "insurance-policies-2026-11-30.csv",
    );
  });
});
