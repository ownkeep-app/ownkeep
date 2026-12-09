import { describe, expect, it } from "vitest";

import { policyFixture } from "@/test/insurance";
import { defaultSettings } from "@/vault/model";
import {
  buildInsuranceIndex,
  companies,
  emptyCashValueForm,
  emptyClaimForm,
  emptyPayoutForm,
  emptyPolicyForm,
  formatDay,
  formatMoney,
  formatPayoutAmount,
  formatPolicyTime,
  formFromPolicy,
  insurancePolicies,
  insuredPeople,
  planInsuranceImport,
  policyFromForm,
  readBirthDates,
  readCompanyOptions,
  readChannelOptions,
  readKindOptions,
  readPolicy,
  validatePolicyForm,
  type PolicyForm,
} from "./logic";
import type { InsurancePolicy } from "./types";

const NOW = "2026-11-30T10:00:00.000Z";

const fullPolicy = policyFixture({
  coverageUntil: { date: null, age: 80 },
  kind: "理财",
  guaranteedRate: 3.5,
  expectedRate: 4,
  surrenderValue: 12000,
  surrenderValueDate: "2026-10-01",
  paymentsStoppedOn: "2025-01-01",
  payouts: [
    {
      id: "p1",
      start: { date: null, age: 60 },
      frequency: "monthly",
      amount: 2000,
      times: null,
      note: "pension",
    },
    {
      id: "p2",
      start: { date: "2048-02-06", age: null },
      frequency: "once",
      amount: 46800,
      times: null,
      note: "",
    },
  ],
  cashValues: [
    { id: "c1", at: { date: null, age: 20 }, amount: 143600, note: "lump sum" },
  ],
  claims: [
    { id: "k1", date: "2024-05-01", amount: 5000, description: "Clinic" },
  ],
  notes: "note",
});

function validForm(overrides: Partial<PolicyForm> = {}): PolicyForm {
  return {
    ...emptyPolicyForm({ companies: ["Acme"], kinds: ["理财"] }),
    name: "Plan",
    premium: "100",
    paymentYears: "5",
    firstPaymentDate: "2026-01-01",
    ...overrides,
  };
}

describe("readPolicy", () => {
  it("keeps a complete policy as-is", () => {
    expect(readPolicy(fullPolicy)).toEqual(fullPolicy);
  });

  it("fills defaults for missing or invalid fields", () => {
    const policy = readPolicy({
      id: "x",
      name: "  Bare  ",
      premium: -5,
      paymentYears: 0,
      type: "nope",
      status: "nope",
      paymentFrequency: "weekly",
      firstPaymentDate: "2026-02-30",
      payouts: [
        { amount: 1, times: 0, start: { date: "bad", age: "60" } },
        { amount: "x" },
        "junk",
      ],
      cashValues: [{ amount: 3 }, { amount: null }],
      claims: [{ date: "2026-01-01" }, { date: "nope" }],
      coverageUntil: "forever",
    })!;
    expect(policy.name).toBe("Bare");
    expect(policy.premium).toBe(0);
    expect(policy.paymentYears).toBe(1);
    expect(policy.type).toBe("other");
    expect(policy.status).toBe("active");
    expect(policy.paymentFrequency).toBe("yearly");
    expect(policy.currency).toBe("CNY");
    expect(policy.kind).toBe("消费");
    expect(policy.firstPaymentDate).toBe("");
    expect(policy.coverageUntil).toEqual({ date: null, age: null });
    expect(policy.payouts).toHaveLength(1);
    expect(policy.payouts[0]).toMatchObject({
      frequency: "once",
      times: null,
      start: { date: null, age: null },
    });
    expect(policy.payouts[0].id).toEqual(expect.any(String));
    expect(policy.cashValues).toHaveLength(1);
    expect(policy.claims).toEqual([
      {
        id: expect.any(String),
        date: "2026-01-01",
        amount: 0,
        description: "",
      },
    ]);
  });

  it("reads a kind from the old savings flag when none is stored", () => {
    expect(readPolicy({ id: "a", name: "A", savings: true })!.kind).toBe(
      "理财",
    );
    expect(readPolicy({ id: "b", name: "B", savings: false })!.kind).toBe(
      "消费",
    );
    expect(
      readPolicy({ id: "c", name: "C", kind: " 社保 ", savings: true })!.kind,
    ).toBe("社保");
  });

  it("reads a missing purchase channel as unset", () => {
    expect(readPolicy({ id: "a", name: "A" })!.channel).toBe("");
    expect(readPolicy({ id: "b", name: "B", channel: " 银行 " })!.channel).toBe(
      "银行",
    );
  });

  it("rejects entries without an id or a name", () => {
    expect(readPolicy(null)).toBeNull();
    expect(readPolicy([])).toBeNull();
    expect(readPolicy({ id: "x", name: " " })).toBeNull();
    expect(readPolicy({ name: "No id" })).toBeNull();
    expect(insurancePolicies([fullPolicy, { junk: true }])).toEqual([
      fullPolicy,
    ]);
  });
});

describe("settings and lists", () => {
  it("reads valid birth dates only", () => {
    const settings = defaultSettings();
    expect(readBirthDates(settings)).toEqual({});
    settings.modules.insurance = {
      enabled: true,
      birthDates: { Sam: "2009-03-15", " ": "2000-01-01", Bad: "soon" },
    };
    expect(readBirthDates(settings)).toEqual({ Sam: "2009-03-15" });
  });

  it("reads the insurer list, falling back to the defaults", () => {
    const settings = defaultSettings();
    expect(readCompanyOptions(settings)).toEqual([
      "太平洋",
      "中信保诚",
      "中国",
    ]);
    settings.modules.insurance = {
      enabled: true,
      companyOptions: [" Acme ", "Acme", 3, ""],
    };
    expect(readCompanyOptions(settings)).toEqual(["Acme"]);
    settings.modules.insurance = { enabled: true, companyOptions: [] };
    expect(readCompanyOptions(settings)).toHaveLength(3);
    expect(
      emptyPolicyForm({ companies: ["Acme", "Beta"], kinds: ["消费"] }),
    ).toMatchObject({ company: "Acme", kind: "消费" });
    expect(emptyPolicyForm({ companies: [], kinds: [] })).toMatchObject({
      company: "",
      kind: "",
    });
    expect(readKindOptions(defaultSettings())).toEqual([
      "理财",
      "消费",
      "社保",
    ]);
    settings.modules.insurance = { enabled: true, kindOptions: ["社保"] };
    expect(readKindOptions(settings)).toEqual(["社保"]);
    expect(readChannelOptions(defaultSettings())).toEqual([
      "支付宝",
      "微信",
      "银行",
      "代理人",
    ]);
    settings.modules.insurance = { enabled: true, channelOptions: ["银行"] };
    expect(readChannelOptions(settings)).toEqual(["银行"]);
    expect(emptyPolicyForm({ companies: [], kinds: [] }).channel).toBe("");
  });

  it("lists distinct insured people and companies", () => {
    const policies = [
      policyFixture({ insured: "Sam", company: "Acme" }),
      policyFixture({ insured: " Alex ", company: "" }),
      policyFixture({ insured: "Sam", company: "Beta" }),
    ];
    expect(insuredPeople(policies)).toEqual(["Alex", "Sam"]);
    expect(companies(policies)).toEqual(["Acme", "Beta"]);
  });

  it("builds command-bar entries", () => {
    expect(
      buildInsuranceIndex([policyFixture({ company: "", channel: "银行" })]),
    ).toEqual([
      {
        id: "policy-1",
        moduleId: "insurance",
        type: "insurance",
        searchString: "Lifetime Care P-001  银行 Sam Alex",
        displayLine: "Lifetime Care — Sam",
      },
    ]);
  });
});

describe("edit form", () => {
  it("round-trips a policy through the form", () => {
    const form = formFromPolicy(fullPolicy);
    expect(form.coverageUntil).toEqual({ mode: "age", date: "", age: "80" });
    expect(form.payouts[1].start.mode).toBe("date");
    expect(validatePolicyForm(form)).toBeNull();
    expect(policyFromForm(form, fullPolicy, NOW)).toEqual({
      ...fullPolicy,
      updatedAt: NOW,
    });
  });

  it("creates a new policy with fresh ids and trimmed text", () => {
    const policy = policyFromForm(
      validForm({
        name: " New ",
        paymentFrequency: "single",
        paymentYears: "",
        payouts: [
          {
            ...emptyPayoutForm(),
            start: { mode: "date", date: "2040-01-01", age: "" },
            amount: "2000",
            times: "0",
          },
          {
            ...emptyPayoutForm(),
            frequency: "once",
            start: { mode: "age", date: "", age: "60" },
            amount: "5",
            times: "3",
          },
        ],
        claims: [{ ...emptyClaimForm(), date: "2026-01-01", amount: "" }],
      }),
      undefined,
      NOW,
    );
    expect(policy.id).toEqual(expect.any(String));
    expect(policy.name).toBe("New");
    expect(policy.paymentYears).toBe(1);
    expect(policy.coverageUntil).toEqual({ date: null, age: null });
    expect(policy.payouts.map((plan) => plan.times)).toEqual([null, null]);
    expect(policy.payouts[1].start).toEqual({ date: null, age: 60 });
    expect(policy.claims[0].amount).toBe(0);
    expect(policy.createdAt).toBe(NOW);
  });

  it("reports the first problem with the form", () => {
    const cases: [Partial<PolicyForm>, RegExp][] = [
      [{ name: " " }, /plan name/i],
      [{ company: "" }, /insurer/i],
      [{ kind: " " }, /kind/i],
      [{ premium: "" }, /premium/i],
      [{ premium: "-1" }, /premium/i],
      [{ paymentYears: "1.5" }, /years to pay/i],
      [{ firstPaymentDate: "" }, /first payment/i],
      [{ guaranteedRate: "abc" }, /rates/i],
      [{ coverageUntil: { mode: "age", date: "", age: "" } }, /covered until/i],
      [
        { coverageUntil: { mode: "date", date: "", age: "" } },
        /covered until/i,
      ],
      [{ payouts: [{ ...emptyPayoutForm(), amount: "1" }] }, /each payout/i],
      [
        {
          payouts: [
            {
              ...emptyPayoutForm(),
              start: { mode: "none", date: "", age: "" },
              amount: "1",
            },
          ],
        },
        /each payout/i,
      ],
      [
        {
          payouts: [
            {
              ...emptyPayoutForm(),
              start: { mode: "age", date: "", age: "60" },
              amount: "1",
              times: "-1",
            },
          ],
        },
        /each payout/i,
      ],
      [
        {
          cashValues: [
            {
              ...emptyCashValueForm(),
              at: { mode: "age", date: "", age: "20" },
            },
          ],
        },
        /each stage/i,
      ],
      [{ claims: [emptyClaimForm()] }, /each claim/i],
    ];
    for (const [overrides, message] of cases) {
      expect(
        validatePolicyForm(validForm(overrides)),
        JSON.stringify(overrides),
      ).toMatch(message);
    }
    expect(
      validatePolicyForm(
        validForm({ paymentFrequency: "single", paymentYears: "" }),
      ),
    ).toBeNull();
  });
});

describe("renewal", () => {
  it("reads a missing or unknown renewal mode as a fixed term", () => {
    expect(readPolicy({ id: "a", name: "A" })!.renewal).toBe("none");
    expect(readPolicy({ id: "b", name: "B", renewal: "weekly" })!.renewal).toBe(
      "none",
    );
    expect(readPolicy({ id: "c", name: "C", renewal: "auto" })!.renewal).toBe(
      "auto",
    );
  });

  it("needs no years or cover end, and saves a renewing policy as one open period", () => {
    const form = validForm({
      renewal: "auto",
      paymentFrequency: "single",
      paymentYears: "",
      coverageUntil: { mode: "age", date: "", age: "" },
    });
    expect(validatePolicyForm(form)).toBeNull();
    const policy = policyFromForm(form, undefined, NOW);
    expect(policy.renewal).toBe("auto");
    expect(policy.paymentFrequency).toBe("yearly");
    expect(policy.paymentYears).toBe(1);
    expect(policy.coverageUntil).toEqual({ date: null, age: null });
    expect(
      policyFromForm(
        validForm({ renewal: "manual", paymentFrequency: "monthly" }),
        undefined,
        NOW,
      ).paymentFrequency,
    ).toBe("monthly");
    expect(formFromPolicy(policy).renewal).toBe("auto");
  });
});

describe("planInsuranceImport", () => {
  const existing: InsurancePolicy[] = [policyFixture()];

  it("adds new policies and updates ones with the same policy number", () => {
    const plan = planInsuranceImport(
      JSON.stringify({
        policies: [
          { name: "Renamed", policyNumber: "P-001" },
          { name: "Fresh", policyNumber: "P-002", createdAt: "2020-01-01" },
          { name: "" },
        ],
        birthDates: { Sam: "2009-03-15", Bad: "x" },
      }),
      existing,
      { Alex: "1985-01-01" },
      NOW,
    );
    expect(plan.added).toBe(1);
    expect(plan.updated).toBe(1);
    expect(plan.skipped).toBe(1);
    expect(plan.policies[0]).toMatchObject({
      id: "policy-1",
      name: "Renamed",
      createdAt: existing[0].createdAt,
      updatedAt: NOW,
    });
    expect(plan.policies[1]).toMatchObject({
      name: "Fresh",
      createdAt: "2020-01-01",
    });
    expect(plan.birthDates).toEqual({ Alex: "1985-01-01", Sam: "2009-03-15" });
  });

  it("accepts a bare array and matches by id", () => {
    const plan = planInsuranceImport(
      JSON.stringify([
        { id: "policy-1", name: "Same id", policyNumber: "" },
        42,
      ]),
      existing,
      {},
      NOW,
    );
    expect(plan).toMatchObject({ added: 0, updated: 1, skipped: 1 });
    expect(plan.policies[0].name).toBe("Same id");
    expect(plan.policies[0].createdAt).toBe(existing[0].createdAt);
    const added = planInsuranceImport(
      JSON.stringify([{ name: "New" }]),
      [],
      {},
      NOW,
    );
    expect(added.policies[0].createdAt).toBe(NOW);
  });

  it("matches policies without a number by plan, insured and first payment", () => {
    const yearly = policyFixture({
      id: "y",
      policyNumber: "",
      name: "Hospital",
      insured: "Sam",
    });
    const plan = planInsuranceImport(
      JSON.stringify([
        {
          name: "Hospital",
          insured: "Sam",
          firstPaymentDate: "2020-03-01",
          company: "New",
        },
        { name: "Hospital", insured: "Alex", firstPaymentDate: "2020-03-01" },
      ]),
      [policyFixture(), yearly],
      {},
      NOW,
    );
    expect(plan).toMatchObject({ added: 1, updated: 1 });
    expect(plan.policies[1]).toMatchObject({ id: "y", company: "New" });
  });

  it("rejects text without a policy list", () => {
    expect(() => planInsuranceImport("{}", [], {}, NOW)).toThrow(
      /no policy list/i,
    );
    expect(() => planInsuranceImport("not json", [], {}, NOW)).toThrow(
      SyntaxError,
    );
  });
});

describe("formatting", () => {
  it("formats money, dropping decimals on whole amounts", () => {
    expect(formatMoney(2820, "CNY")).toMatch(/2,820$/);
    expect(formatMoney(12.5, "USD")).toBe("$12.50");
    expect(formatMoney(3, "")).toMatch(/3$/);
    expect(formatMoney(3, "NOT A CODE")).toBe("NOT A CODE 3");
  });

  it("formats days and policy times", () => {
    expect(formatDay("2027-01-01")).toBe("Jan 1, 2027");
    expect(formatDay("nope")).toBe("-");
    expect(formatPolicyTime({ date: "2027-01-01", age: 18 })).toBe(
      "Jan 1, 2027 (age 18)",
    );
    expect(formatPolicyTime({ date: "2027-01-01", age: null })).toBe(
      "Jan 1, 2027",
    );
    expect(formatPolicyTime({ date: null, age: 60 })).toBe("At 60");
    expect(formatPolicyTime({ date: null, age: null })).toBe("-");
  });

  it("describes payout amounts", () => {
    const [monthly, once] = fullPolicy.payouts;
    expect(formatPayoutAmount(monthly, "USD")).toBe("$2,000 a month for life");
    expect(
      formatPayoutAmount({ ...monthly, frequency: "yearly", times: 4 }, "USD"),
    ).toBe("$2,000 a year, 4 times");
    expect(formatPayoutAmount(once, "USD")).toBe("$46,800 once");
  });
});

describe("e-contract", () => {
  const file = {
    id: "f1",
    name: "contract.pdf",
    dataUrl: "data:application/pdf;base64,AA==",
  };
  const link = "https://insurer.example/policy/1";
  const read = (eContract: unknown) =>
    readPolicy({ id: "x", name: "Plan", eContract })?.eContract;

  it("reads a link, a bare URL string, or a file, and drops anything else", () => {
    expect(read(undefined)).toBeNull();
    expect(read(` ${link} `)).toEqual({ type: "link", url: link });
    expect(read({ type: "link", url: link })).toEqual({
      type: "link",
      url: link,
    });
    expect(read("ftp://insurer.example/x")).toBeNull();
    expect(read({ type: "link", url: 5 })).toBeNull();
    expect(read({ type: "file", file })).toEqual({ type: "file", file });
    expect(
      read({ type: "file", file: { name: "a", dataUrl: "nope" } }),
    ).toBeNull();
    expect(read({ type: "file", file: "x" })).toBeNull();
    expect(read({ type: "other" })).toBeNull();
    expect(read(42)).toBeNull();
    const withoutId = read({ type: "file", file: { dataUrl: file.dataUrl } });
    expect(withoutId).toMatchObject({
      type: "file",
      file: { name: "", dataUrl: file.dataUrl },
    });
    expect(withoutId?.type === "file" && withoutId.file.id).toBeTruthy();
  });

  it("round-trips through the form and saves only the chosen mode", () => {
    const empty = emptyPolicyForm({ companies: ["A"], kinds: ["K"] });
    expect(empty.eContract).toEqual({ mode: "none", file: null, url: "" });

    const withFile = formFromPolicy(
      policyFixture({ eContract: { type: "file", file } }),
    );
    expect(withFile.eContract).toEqual({ mode: "file", file, url: "" });
    expect(policyFromForm(withFile, undefined, NOW).eContract).toEqual({
      type: "file",
      file,
    });

    const withLink = formFromPolicy(
      policyFixture({ eContract: { type: "link", url: link } }),
    );
    expect(withLink.eContract).toEqual({ mode: "link", file: null, url: link });
    const padded: PolicyForm = {
      ...withLink,
      eContract: { mode: "link", file, url: ` ${link} ` },
    };
    expect(policyFromForm(padded, undefined, NOW).eContract).toEqual({
      type: "link",
      url: link,
    });

    const none: PolicyForm = {
      ...withFile,
      eContract: { mode: "none", file, url: link },
    };
    expect(policyFromForm(none, undefined, NOW).eContract).toBeNull();
  });

  it("requires a file in file mode and an http(s) address in link mode", () => {
    const base = formFromPolicy(policyFixture());
    expect(validatePolicyForm(base)).toBeNull();
    expect(
      validatePolicyForm({
        ...base,
        eContract: { mode: "file", file: null, url: "" },
      }),
    ).toMatch(/file/i);
    expect(
      validatePolicyForm({
        ...base,
        eContract: { mode: "link", file: null, url: "insurer" },
      }),
    ).toMatch(/http/i);
    expect(
      validatePolicyForm({
        ...base,
        eContract: { mode: "link", file: null, url: link },
      }),
    ).toBeNull();
  });

  it("keeps the attached contract when an import has none, and takes the file's otherwise", () => {
    const stored = policyFixture({ eContract: { type: "file", file } });
    const kept = planInsuranceImport(
      JSON.stringify([
        { name: stored.name, policyNumber: stored.policyNumber },
      ]),
      [stored],
      {},
      NOW,
    );
    expect(kept.policies[0].eContract).toEqual({ type: "file", file });
    const replaced = planInsuranceImport(
      JSON.stringify([
        {
          name: stored.name,
          policyNumber: stored.policyNumber,
          eContract: link,
        },
      ]),
      [stored],
      {},
      NOW,
    );
    expect(replaced.policies[0].eContract).toEqual({ type: "link", url: link });
  });
});

describe("attachments", () => {
  const photo = {
    id: "a1",
    name: "chat.jpg",
    dataUrl: "data:image/jpeg;base64,CC",
  };
  const pdf = {
    id: "a2",
    name: "illustration.pdf",
    dataUrl: "data:application/pdf;base64,AA==",
  };

  it("reads stored files and drops entries without a data URL", () => {
    const policy = readPolicy({
      id: "x",
      name: "Plan",
      attachments: [
        photo,
        { name: "broken", dataUrl: "http://x" },
        "junk",
        pdf,
      ],
    });
    expect(policy?.attachments).toEqual([photo, pdf]);
    expect(readPolicy({ id: "x", name: "Plan" })?.attachments).toEqual([]);
  });

  it("passes through the form", () => {
    expect(emptyPolicyForm({ companies: [], kinds: [] }).attachments).toEqual(
      [],
    );
    const form = formFromPolicy(policyFixture({ attachments: [photo] }));
    expect(form.attachments).toEqual([photo]);
    expect(
      policyFromForm({ ...form, attachments: [photo, pdf] }, undefined, NOW)
        .attachments,
    ).toEqual([photo, pdf]);
  });

  it("keeps attached files when an import has none, and takes the file's otherwise", () => {
    const stored = policyFixture({ attachments: [photo] });
    const entry = { name: stored.name, policyNumber: stored.policyNumber };
    expect(
      planInsuranceImport(JSON.stringify([entry]), [stored], {}, NOW)
        .policies[0].attachments,
    ).toEqual([photo]);
    expect(
      planInsuranceImport(
        JSON.stringify([{ ...entry, attachments: [pdf] }]),
        [stored],
        {},
        NOW,
      ).policies[0].attachments,
    ).toEqual([pdf]);
  });
});
