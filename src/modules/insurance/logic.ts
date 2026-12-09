/**
 * Insurance policies as data: reading the stored slice, the edit form, JSON import, the command-bar
 * index and display formatting. Date math lives in `./schedule`.
 */

import { DEFAULT_CURRENCY } from "@/components/currency-select";
import { currentLocale, t } from "@/i18n";
import type { Attachment } from "@/lib/attachment";
import { parseDateInput } from "@/lib/date";
import { isHttpUrl } from "@/lib/url";
import type { IndexEntry } from "@/modules/types";
import type { VaultSettings } from "@/vault/model";
import type { PolicySummary } from "./schedule";
import { resolveOptionList } from "@/vault/taxonomy";
import {
  type BirthDates,
  type CashValuePoint,
  type ClaimRecord,
  type EContract,
  INSURANCE_MODULE_ID,
  type InsurancePolicy,
  PAYMENT_FREQUENCIES,
  type PaymentFrequency,
  PAYOUT_FREQUENCIES,
  type PayoutFrequency,
  type PayoutPlan,
  POLICY_STATUSES,
  POLICY_TYPES,
  type PolicyStatus,
  type PolicyTime,
  type PolicyType,
  RENEWAL_MODES,
  type RenewalMode,
} from "./types";

// --- reading stored (or imported) data ---

type Raw = Record<string, unknown>;

const isRecord = (value: unknown): value is Raw =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const text = (value: unknown): string =>
  typeof value === "string" ? value : "";

const finiteNumber = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

const dateText = (value: unknown): string =>
  typeof value === "string" && parseDateInput(value) ? value : "";

function oneOf<T extends string>(
  options: readonly T[],
  value: unknown,
  fallback: T,
): T {
  return options.includes(value as T) ? (value as T) : fallback;
}

function readTime(value: unknown): PolicyTime {
  if (!isRecord(value)) return { date: null, age: null };
  return {
    date: dateText(value.date) || null,
    age: finiteNumber(value.age),
  };
}

function readList<T>(value: unknown, read: (raw: Raw) => T | null): T[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    const item = isRecord(raw) ? read(raw) : null;
    return item ? [item] : [];
  });
}

const rowId = (raw: Raw): string =>
  typeof raw.id === "string" && raw.id ? raw.id : crypto.randomUUID();

function readPayout(raw: Raw): PayoutPlan | null {
  const amount = finiteNumber(raw.amount);
  if (amount === null) return null;
  const times = finiteNumber(raw.times);
  return {
    id: rowId(raw),
    start: readTime(raw.start),
    frequency: oneOf(PAYOUT_FREQUENCIES, raw.frequency, "once"),
    amount,
    times: times !== null && times > 0 ? Math.floor(times) : null,
    note: text(raw.note),
  };
}

function readCashValue(raw: Raw): CashValuePoint | null {
  const amount = finiteNumber(raw.amount);
  if (amount === null) return null;
  return { id: rowId(raw), at: readTime(raw.at), amount, note: text(raw.note) };
}

function readClaim(raw: Raw): ClaimRecord | null {
  const date = dateText(raw.date);
  if (!date) return null;
  return {
    id: rowId(raw),
    date,
    amount: finiteNumber(raw.amount) ?? 0,
    description: text(raw.description),
  };
}

function readStoredAttachment(value: unknown): Attachment | null {
  if (!isRecord(value)) return null;
  const dataUrl = text(value.dataUrl);
  if (!dataUrl.startsWith("data:")) return null;
  return {
    id: text(value.id) || crypto.randomUUID(),
    name: text(value.name),
    dataUrl,
  };
}

/** A contract file or http(s) link; a bare URL string (handy in an import file) reads as a link. */
function readEContract(value: unknown): EContract | null {
  if (typeof value === "string") {
    const url = value.trim();
    return isHttpUrl(url) ? { type: "link", url } : null;
  }
  if (!isRecord(value)) return null;
  if (value.type === "link") return readEContract(value.url);
  const file = value.type === "file" ? readStoredAttachment(value.file) : null;
  return file ? { type: "file", file } : null;
}

/**
 * A stored or imported policy with every field filled, or null when it has no id or name. Lenient on
 * purpose: an import file may leave fields out, and an older build may not know a newer field.
 */
export function readPolicy(raw: unknown): InsurancePolicy | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name).trim();
  if (!id || !name) return null;
  const premium = finiteNumber(raw.premium);
  const years = finiteNumber(raw.paymentYears);
  return {
    id,
    name,
    policyNumber: text(raw.policyNumber),
    company: text(raw.company),
    type: oneOf(POLICY_TYPES, raw.type, "other"),
    status: oneOf(POLICY_STATUSES, raw.status, "active"),
    policyholder: text(raw.policyholder),
    insured: text(raw.insured),
    beneficiary: text(raw.beneficiary),
    premium: premium !== null && premium >= 0 ? premium : 0,
    currency: text(raw.currency) || DEFAULT_CURRENCY,
    paymentFrequency: oneOf(
      PAYMENT_FREQUENCIES,
      raw.paymentFrequency,
      "yearly",
    ),
    paymentYears: years !== null && years >= 1 ? Math.floor(years) : 1,
    renewal: oneOf(RENEWAL_MODES, raw.renewal, "none"),
    firstPaymentDate: dateText(raw.firstPaymentDate),
    paymentsStoppedOn: dateText(raw.paymentsStoppedOn),
    paymentAccount: text(raw.paymentAccount),
    sumInsured: text(raw.sumInsured),
    coverage: text(raw.coverage),
    coverageUntil: readTime(raw.coverageUntil),
    kind: text(raw.kind).trim() || legacyKind(raw),
    channel: text(raw.channel).trim(),
    guaranteedRate: finiteNumber(raw.guaranteedRate),
    expectedRate: finiteNumber(raw.expectedRate),
    surrenderValue: finiteNumber(raw.surrenderValue),
    surrenderValueDate: dateText(raw.surrenderValueDate),
    payouts: readList(raw.payouts, readPayout),
    cashValues: readList(raw.cashValues, readCashValue),
    claims: readList(raw.claims, readClaim),
    eContract: readEContract(raw.eContract),
    attachments: readList(raw.attachments, readStoredAttachment),
    notes: text(raw.notes),
    createdAt: text(raw.createdAt),
    updatedAt: text(raw.updatedAt),
  };
}

export function insurancePolicies(items: unknown[]): InsurancePolicy[] {
  return items.flatMap((item) => {
    const policy = readPolicy(item);
    return policy ? [policy] : [];
  });
}

/** Kinds a policy can pick from until the list is edited in Settings → Insurance. */
export const DEFAULT_KIND_OPTIONS = ["理财", "消费", "社保"] as const;

/**
 * Policies saved before kinds existed carried a 理财型 (savings) flag instead: flagged ones read as
 * the savings kind, the rest as consumer cover.
 */
function legacyKind(raw: Raw): string {
  return raw.savings === true
    ? DEFAULT_KIND_OPTIONS[0]
    : DEFAULT_KIND_OPTIONS[1];
}

export function readKindOptions(settings: VaultSettings): string[] {
  return resolveOptionList(settings.modules[INSURANCE_MODULE_ID]?.kindOptions, [
    ...DEFAULT_KIND_OPTIONS,
  ]);
}

/** Purchase channels (购买处) a policy can pick from until the list is edited in Settings → Insurance. */
export const DEFAULT_CHANNEL_OPTIONS = [
  "支付宝",
  "微信",
  "银行",
  "代理人",
] as const;

export function readChannelOptions(settings: VaultSettings): string[] {
  return resolveOptionList(
    settings.modules[INSURANCE_MODULE_ID]?.channelOptions,
    [...DEFAULT_CHANNEL_OPTIONS],
  );
}

/** Insurers a policy can pick from until the list is edited in Settings → Insurance. */
export const DEFAULT_COMPANY_OPTIONS = ["太平洋", "中信保诚", "中国"] as const;

export function readCompanyOptions(settings: VaultSettings): string[] {
  return resolveOptionList(
    settings.modules[INSURANCE_MODULE_ID]?.companyOptions,
    [...DEFAULT_COMPANY_OPTIONS],
  );
}

export function readBirthDates(settings: VaultSettings): BirthDates {
  return birthDatesFrom(settings.modules[INSURANCE_MODULE_ID]?.birthDates);
}

function birthDatesFrom(raw: unknown): BirthDates {
  if (!isRecord(raw)) return {};
  return Object.fromEntries(
    Object.entries(raw).filter(
      ([name, date]) => name.trim() && dateText(date),
    ) as [string, string][],
  );
}

/** The distinct non-empty values of one text field across policies, sorted, for filters. */
function distinctValues(
  policies: InsurancePolicy[],
  field: "insured" | "company" | "kind",
): string[] {
  return [
    ...new Set(policies.map((policy) => policy[field].trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));
}

/** Everyone insured by a policy, for the birth-date settings and the person filter. */
export const insuredPeople = (policies: InsurancePolicy[]) =>
  distinctValues(policies, "insured");

export const companies = (policies: InsurancePolicy[]) =>
  distinctValues(policies, "company");

export const kinds = (policies: InsurancePolicy[]) =>
  distinctValues(policies, "kind");

// --- command bar ---

export function buildInsuranceIndex(policies: InsurancePolicy[]): IndexEntry[] {
  return policies.map((policy) => ({
    id: policy.id,
    moduleId: INSURANCE_MODULE_ID,
    type: "insurance",
    searchString: [
      policy.name,
      policy.policyNumber,
      policy.company,
      policy.channel,
      policy.insured,
      policy.policyholder,
    ].join(" "),
    displayLine: [policy.name, policy.insured, policy.company]
      .filter((part) => part.trim())
      .join(" — "),
  }));
}

// --- edit form ---

export type TimeMode = "date" | "age" | "none";

export interface TimeForm {
  mode: TimeMode;
  date: string;
  age: string;
}

export interface PayoutForm {
  id: string;
  start: TimeForm;
  frequency: PayoutFrequency;
  amount: string;
  times: string;
  note: string;
}

export interface CashValueForm {
  id: string;
  at: TimeForm;
  amount: string;
  note: string;
}

export interface ClaimForm {
  id: string;
  date: string;
  amount: string;
  description: string;
}

export type EContractMode = "none" | "file" | "link";

/** Both the file and the link are kept while editing, so switching modes back loses nothing. */
export interface EContractForm {
  mode: EContractMode;
  file: Attachment | null;
  url: string;
}

export interface PolicyForm {
  name: string;
  policyNumber: string;
  company: string;
  type: PolicyType;
  status: PolicyStatus;
  policyholder: string;
  insured: string;
  beneficiary: string;
  premium: string;
  currency: string;
  paymentFrequency: PaymentFrequency;
  paymentYears: string;
  renewal: RenewalMode;
  firstPaymentDate: string;
  paymentsStoppedOn: string;
  paymentAccount: string;
  sumInsured: string;
  coverage: string;
  coverageUntil: TimeForm;
  kind: string;
  channel: string;
  guaranteedRate: string;
  expectedRate: string;
  surrenderValue: string;
  surrenderValueDate: string;
  payouts: PayoutForm[];
  cashValues: CashValueForm[];
  claims: ClaimForm[];
  eContract: EContractForm;
  attachments: Attachment[];
  notes: string;
}

const numberText = (value: number | null): string =>
  value === null ? "" : String(value);

function timeForm(time: PolicyTime): TimeForm {
  const mode: TimeMode = time.date
    ? "date"
    : time.age !== null
      ? "age"
      : "none";
  return { mode, date: time.date ?? "", age: numberText(time.age) };
}

function eContractForm(contract: EContract | null): EContractForm {
  if (!contract) return { mode: "none", file: null, url: "" };
  return contract.type === "file"
    ? { mode: "file", file: contract.file, url: "" }
    : { mode: "link", file: null, url: contract.url };
}

export const emptyTimeForm = (mode: TimeMode): TimeForm => ({
  mode,
  date: "",
  age: "",
});

export const emptyPayoutForm = (): PayoutForm => ({
  id: crypto.randomUUID(),
  start: emptyTimeForm("date"),
  frequency: "monthly",
  amount: "",
  times: "",
  note: "",
});

export const emptyCashValueForm = (): CashValueForm => ({
  id: crypto.randomUUID(),
  at: emptyTimeForm("age"),
  amount: "",
  note: "",
});

export const emptyClaimForm = (): ClaimForm => ({
  id: crypto.randomUUID(),
  date: "",
  amount: "",
  description: "",
});

/**
 * A blank form; insurer and kind start on their first option, since every policy names both. The
 * purchase channel is optional and starts unset.
 */
export function emptyPolicyForm(options: {
  companies: readonly string[];
  kinds: readonly string[];
}): PolicyForm {
  return {
    name: "",
    policyNumber: "",
    company: options.companies[0] ?? "",
    kind: options.kinds[0] ?? "",
    channel: "",
    type: "criticalIllness",
    status: "active",
    policyholder: "",
    insured: "",
    beneficiary: "",
    premium: "",
    currency: DEFAULT_CURRENCY,
    paymentFrequency: "yearly",
    paymentYears: "",
    renewal: "none",
    firstPaymentDate: "",
    paymentsStoppedOn: "",
    paymentAccount: "",
    sumInsured: "",
    coverage: "",
    coverageUntil: emptyTimeForm("none"),
    guaranteedRate: "",
    expectedRate: "",
    surrenderValue: "",
    surrenderValueDate: "",
    payouts: [],
    cashValues: [],
    claims: [],
    eContract: eContractForm(null),
    attachments: [],
    notes: "",
  };
}

export function formFromPolicy(policy: InsurancePolicy): PolicyForm {
  return {
    ...policy,
    premium: String(policy.premium),
    paymentYears: String(policy.paymentYears),
    coverageUntil: timeForm(policy.coverageUntil),
    guaranteedRate: numberText(policy.guaranteedRate),
    expectedRate: numberText(policy.expectedRate),
    surrenderValue: numberText(policy.surrenderValue),
    payouts: policy.payouts.map((plan) => ({
      id: plan.id,
      start: timeForm(plan.start),
      frequency: plan.frequency,
      amount: String(plan.amount),
      times: numberText(plan.times),
      note: plan.note,
    })),
    cashValues: policy.cashValues.map((point) => ({
      id: point.id,
      at: timeForm(point.at),
      amount: String(point.amount),
      note: point.note,
    })),
    claims: policy.claims.map((claim) => ({
      ...claim,
      amount: String(claim.amount),
    })),
    eContract: eContractForm(policy.eContract),
  };
}

/** A blank field is null; anything else must be a number (NaN signals invalid input). */
function optionalNumber(value: string): number | null {
  return value.trim() === "" ? null : Number(value);
}

const isInvalidNumber = (value: number | null) =>
  value !== null && (!Number.isFinite(value) || value < 0);

function parseTime(form: TimeForm): PolicyTime {
  if (form.mode === "date") return { date: form.date || null, age: null };
  if (form.mode === "age") return { date: null, age: optionalNumber(form.age) };
  return { date: null, age: null };
}

const isTimeIncomplete = (form: TimeForm) =>
  (form.mode === "date" && !parseDateInput(form.date)) ||
  (form.mode === "age" &&
    (form.age.trim() === "" || isInvalidNumber(Number(form.age))));

/** The first problem with the form, as a message to show, or null when it can be saved. */
export function validatePolicyForm(form: PolicyForm): string | null {
  if (!form.name.trim()) return t("insurance.error.nameRequired");
  if (!form.company.trim()) return t("insurance.error.companyRequired");
  if (!form.kind.trim()) return t("insurance.error.kindRequired");
  const premium = optionalNumber(form.premium);
  if (premium === null || isInvalidNumber(premium)) {
    return t("insurance.error.premiumInvalid");
  }
  const years = Number(form.paymentYears);
  if (
    form.renewal === "none" &&
    form.paymentFrequency !== "single" &&
    (!Number.isInteger(years) || years < 1)
  ) {
    return t("insurance.error.yearsInvalid");
  }
  if (!parseDateInput(form.firstPaymentDate)) {
    return t("insurance.error.firstPaymentRequired");
  }
  const rates = [form.guaranteedRate, form.expectedRate, form.surrenderValue];
  if (rates.some((value) => isInvalidNumber(optionalNumber(value)))) {
    return t("insurance.error.numberInvalid");
  }
  if (
    form.renewal === "none" &&
    form.coverageUntil.mode !== "none" &&
    isTimeIncomplete(form.coverageUntil)
  ) {
    return t("insurance.error.timeIncomplete");
  }
  for (const plan of form.payouts) {
    const amount = optionalNumber(plan.amount);
    const times = optionalNumber(plan.times);
    if (
      isTimeIncomplete(plan.start) ||
      plan.start.mode === "none" ||
      amount === null ||
      isInvalidNumber(amount) ||
      isInvalidNumber(times)
    ) {
      return t("insurance.error.payoutInvalid");
    }
  }
  for (const point of form.cashValues) {
    const amount = optionalNumber(point.amount);
    if (
      isTimeIncomplete(point.at) ||
      point.at.mode === "none" ||
      amount === null ||
      isInvalidNumber(amount)
    ) {
      return t("insurance.error.cashValueInvalid");
    }
  }
  for (const claim of form.claims) {
    if (
      !parseDateInput(claim.date) ||
      isInvalidNumber(optionalNumber(claim.amount))
    ) {
      return t("insurance.error.claimInvalid");
    }
  }
  const contract = form.eContract;
  if (contract.mode === "file" && !contract.file) {
    return t("insurance.error.eContractFileRequired");
  }
  if (contract.mode === "link" && !isHttpUrl(contract.url.trim())) {
    return t("insurance.error.eContractLinkInvalid");
  }
  return null;
}

function parseEContract(form: EContractForm): EContract | null {
  if (form.mode === "file" && form.file)
    return { type: "file", file: form.file };
  if (form.mode === "link") return { type: "link", url: form.url.trim() };
  return null;
}

/** Build the policy from a form that passed {@link validatePolicyForm}. */
export function policyFromForm(
  form: PolicyForm,
  existing: InsurancePolicy | undefined,
  now: string,
): InsurancePolicy {
  const times = (value: string) => {
    const parsed = optionalNumber(value);
    return parsed !== null && parsed >= 1 ? Math.floor(parsed) : null;
  };
  const renewing = form.renewal !== "none";
  return {
    id: existing?.id ?? crypto.randomUUID(),
    name: form.name.trim(),
    policyNumber: form.policyNumber.trim(),
    company: form.company.trim(),
    type: form.type,
    status: form.status,
    policyholder: form.policyholder.trim(),
    insured: form.insured.trim(),
    beneficiary: form.beneficiary.trim(),
    premium: Number(form.premium),
    currency: form.currency,
    // A renewing policy pays one period at a time, never in a single lump, and has no set end.
    paymentFrequency:
      renewing && form.paymentFrequency === "single"
        ? "yearly"
        : form.paymentFrequency,
    paymentYears:
      renewing || form.paymentFrequency === "single"
        ? 1
        : Number(form.paymentYears),
    renewal: form.renewal,
    firstPaymentDate: form.firstPaymentDate,
    paymentsStoppedOn: form.paymentsStoppedOn,
    paymentAccount: form.paymentAccount.trim(),
    sumInsured: form.sumInsured.trim(),
    coverage: form.coverage.trim(),
    coverageUntil: renewing
      ? { date: null, age: null }
      : parseTime(form.coverageUntil),
    kind: form.kind.trim(),
    channel: form.channel.trim(),
    guaranteedRate: optionalNumber(form.guaranteedRate),
    expectedRate: optionalNumber(form.expectedRate),
    surrenderValue: optionalNumber(form.surrenderValue),
    surrenderValueDate: form.surrenderValueDate,
    payouts: form.payouts.map((plan) => ({
      id: plan.id,
      start: parseTime(plan.start),
      frequency: plan.frequency,
      amount: Number(plan.amount),
      times: plan.frequency === "once" ? null : times(plan.times),
      note: plan.note.trim(),
    })),
    cashValues: form.cashValues.map((point) => ({
      id: point.id,
      at: parseTime(point.at),
      amount: Number(point.amount),
      note: point.note.trim(),
    })),
    claims: form.claims.map((claim) => ({
      id: claim.id,
      date: claim.date,
      amount: optionalNumber(claim.amount) ?? 0,
      description: claim.description.trim(),
    })),
    eContract: parseEContract(form.eContract),
    attachments: form.attachments,
    notes: form.notes,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  };
}

// --- import ---

export interface ImportPlan {
  /** The whole slice after the import. */
  policies: InsurancePolicy[];
  added: number;
  updated: number;
  /** Entries left out because they had no name. */
  skipped: number;
  /** Birth dates from the file, merged over the ones already set. */
  birthDates: BirthDates;
}

/**
 * The same policy: same id or policy number, or, when it has no number (e.g. one-year cover), the
 * same plan, insured person and first payment. This makes importing the same file twice update in
 * place instead of duplicating policies.
 */
function isSamePolicy(stored: InsurancePolicy, incoming: InsurancePolicy) {
  if (stored.id === incoming.id) return true;
  if (incoming.policyNumber)
    return stored.policyNumber === incoming.policyNumber;
  return (
    stored.policyNumber === "" &&
    stored.name === incoming.name &&
    stored.insured === incoming.insured &&
    stored.firstPaymentDate === incoming.firstPaymentDate
  );
}

/**
 * Plan a JSON import: either an array of policies or `{ policies, birthDates }`. A policy matching a
 * stored one ({@link isSamePolicy}) replaces it, keeping its id (and its e-contract and attachments
 * when the file has none); the rest are added. Throws on text that isn't JSON or has no policy list.
 */
export function planInsuranceImport(
  json: string,
  existing: InsurancePolicy[],
  existingBirthDates: BirthDates,
  now: string,
): ImportPlan {
  const parsed: unknown = JSON.parse(json);
  const rawPolicies = Array.isArray(parsed)
    ? parsed
    : isRecord(parsed) && Array.isArray(parsed.policies)
      ? parsed.policies
      : null;
  if (!rawPolicies) throw new Error(t("insurance.import.noPolicies"));

  const policies = [...existing];
  let added = 0;
  let updated = 0;
  let skipped = 0;
  for (const raw of rawPolicies) {
    const incoming = readPolicy(
      isRecord(raw) ? { id: crypto.randomUUID(), ...raw } : raw,
    );
    if (!incoming) {
      skipped += 1;
      continue;
    }
    const index = policies.findIndex((policy) =>
      isSamePolicy(policy, incoming),
    );
    if (index >= 0) {
      const current = policies[index];
      policies[index] = {
        ...incoming,
        // An import file rarely carries files; keep the ones attached in the app.
        eContract: incoming.eContract ?? current.eContract,
        attachments: incoming.attachments.length
          ? incoming.attachments
          : current.attachments,
        id: current.id,
        createdAt: current.createdAt,
        updatedAt: now,
      };
      updated += 1;
    } else {
      policies.push({
        ...incoming,
        createdAt: incoming.createdAt || now,
        updatedAt: now,
      });
      added += 1;
    }
  }

  const fileBirthDates = isRecord(parsed)
    ? birthDatesFrom(parsed.birthDates)
    : {};
  return {
    policies,
    added,
    updated,
    skipped,
    birthDates: { ...existingBirthDates, ...fileBirthDates },
  };
}

// --- formatting ---

/** Money in the active locale, e.g. `¥2,820` / `CN¥2,820.00`; whole amounts drop the decimals. */
export function formatMoney(amount: number, currency: string): string {
  const fractionDigits = Number.isInteger(amount) ? 0 : 2;
  try {
    return new Intl.NumberFormat(currentLocale(), {
      style: "currency",
      currency: currency.trim().toUpperCase() || DEFAULT_CURRENCY,
      minimumFractionDigits: fractionDigits,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(fractionDigits)}`;
  }
}

/** A `YYYY-MM-DD` day in the active locale, e.g. `2027年1月1日` / `Jan 1, 2027`. */
export function formatDay(day: string): string {
  const date = parseDateInput(day);
  if (!date) return "-";
  return date.toLocaleDateString(currentLocale(), {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

/** A resolved time: the date, the age ("60岁"), or both ("2040年1月1日（60岁）"). */
export function formatPolicyTime(time: PolicyTime): string {
  if (time.date && time.age !== null) {
    return t("insurance.dateAtAge", {
      date: formatDay(time.date),
      age: time.age,
    });
  }
  if (time.date) return formatDay(time.date);
  if (time.age !== null) return t("insurance.atAge", { age: time.age });
  return "-";
}

/** "Yearly, 20 years", "Single payment" or, renewing, "Yearly · Auto-renew (auto-debit)". */
export function describePaymentPlan(policy: InsurancePolicy): string {
  const frequency = t(`insurance.frequency.${policy.paymentFrequency}`);
  if (policy.renewal !== "none") {
    return `${frequency} · ${t(`insurance.renewal.${policy.renewal}`)}`;
  }
  return policy.paymentFrequency === "single"
    ? frequency
    : t("insurance.paymentPlan", { frequency, years: policy.paymentYears });
}

/** "7 of 10 paid, 3 to go", or "3 paid, renews each period" for a renewing policy. */
export function describeProgress({ policy, progress }: PolicySummary): string {
  return policy.renewal !== "none"
    ? t("insurance.progressDetailRenewing", { paid: progress.paidCount })
    : t("insurance.progressDetail", {
        paid: progress.paidCount,
        total: progress.totalCount,
        left: progress.upcomingDates.length,
      });
}

/** End of cover as a day and/or age; open cover reads For life, or how the policy renews. */
export function describeCoverageUntil({
  policy,
  coverageUntil,
}: PolicySummary): string {
  if (coverageUntil.date || coverageUntil.age !== null) {
    return formatPolicyTime(coverageUntil);
  }
  return policy.renewal === "none"
    ? t("insurance.lifelong")
    : t(`insurance.renewalShort.${policy.renewal}`);
}

/** "2000 a month, 4 times" / "50000 once". */
export function formatPayoutAmount(plan: PayoutPlan, currency: string): string {
  const amount = formatMoney(plan.amount, currency);
  if (plan.frequency === "once")
    return t("insurance.payout.onceAmount", { amount });
  const base = t(`insurance.payout.${plan.frequency}Amount`, { amount });
  return plan.times === null
    ? t("insurance.payout.forLife", { base })
    : t("insurance.payout.times", { base, times: plan.times });
}
