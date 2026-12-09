import type { InsurancePolicy } from "@/modules/insurance/types";

/** A fictional, fully filled policy; override only what a test is about. */
export function policyFixture(
  overrides: Partial<InsurancePolicy> = {},
): InsurancePolicy {
  return {
    id: "policy-1",
    name: "Lifetime Care",
    policyNumber: "P-001",
    company: "Acme Life",
    type: "criticalIllness",
    status: "active",
    policyholder: "Alex",
    insured: "Sam",
    beneficiary: "Alex",
    premium: 1000,
    currency: "CNY",
    paymentFrequency: "yearly",
    paymentYears: 10,
    renewal: "none",
    firstPaymentDate: "2020-03-01",
    paymentsStoppedOn: "",
    paymentAccount: "Bank 1234",
    sumInsured: "100k",
    coverage: "Major illness",
    coverageUntil: { date: null, age: null },
    kind: "消费",
    channel: "",
    guaranteedRate: null,
    expectedRate: null,
    surrenderValue: null,
    surrenderValueDate: "",
    payouts: [],
    cashValues: [],
    claims: [],
    eContract: null,
    attachments: [],
    notes: "",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}
