/**
 * Date math for insurance policies: the premium schedule, payouts, and the totals derived from them.
 *
 * Everything works on local `YYYY-MM-DD` calendar days (compared as strings), so a premium due on
 * the 24th never shifts with the timezone. A premium counts as paid once its day has passed: OwnKeep
 * doesn't record payments, it assumes the schedule was kept up to `paymentsStoppedOn` (if set).
 */

import dayjs from "dayjs";

import { dateToDateInput, parseDateInput } from "@/lib/date";
import type { FinanceFx } from "@/modules/finance/logic";
import {
  type BirthDates,
  type InsurancePolicy,
  type PayoutPlan,
  type PolicyStatus,
  type PolicyTime,
  TERMINAL_STATUSES,
} from "./types";

/** Guards every open-ended loop (a lifelong monthly payout, a corrupt year count). */
const MAX_OCCURRENCES = 1_200;
const DATE_FORMAT = "YYYY-MM-DD";

export function todayKey(now: Date = new Date()): string {
  return dateToDateInput(now);
}

/** The day one year after `today`: the end (exclusive) of the "next year" windows. */
export function oneYearAfter(today: string): string {
  return dayjs(today).add(1, "year").format(DATE_FORMAT);
}

/** A time given as a date, or as the insured's age once their birth date is known. */
export function resolvePolicyTime(
  time: PolicyTime,
  birthDate: string | undefined,
): string | null {
  if (time.date && parseDateInput(time.date)) return time.date;
  if (time.age === null || !birthDate || !parseDateInput(birthDate)) {
    return null;
  }
  return dayjs(birthDate).add(time.age, "year").format(DATE_FORMAT);
}

/** A stored time with its date filled in from the age where possible, keeping the age for display. */
export function resolveTimeForDisplay(
  time: PolicyTime,
  birthDate: string | undefined,
): PolicyTime {
  return {
    date: resolvePolicyTime(time, birthDate),
    age: time.date ? null : time.age,
  };
}

export function birthDateOf(
  policy: InsurancePolicy,
  birthDates: BirthDates,
): string | undefined {
  return birthDates[policy.insured.trim()];
}

/** How far apart premiums fall; a single premium counts as one year's. */
export function paymentUnit(policy: InsurancePolicy): "month" | "year" {
  return policy.paymentFrequency === "monthly" ? "month" : "year";
}

export const isRenewing = (policy: InsurancePolicy): boolean =>
  policy.renewal !== "none";

/**
 * Every premium day of the policy, ignoring status, cut off at `paymentsStoppedOn`. A renewing policy
 * has no last premium, so its schedule runs through the next one on or after `today`.
 */
export function paymentDates(policy: InsurancePolicy, today: string): string[] {
  const start = parseDateInput(policy.firstPaymentDate);
  if (!start) return [];
  const renewing = isRenewing(policy);
  const years = Math.max(0, Math.floor(policy.paymentYears));
  const unit = paymentUnit(policy);
  const count = renewing
    ? MAX_OCCURRENCES
    : policy.paymentFrequency === "single"
      ? 1
      : unit === "month"
        ? years * 12
        : years;
  const dates: string[] = [];
  for (let index = 0; index < Math.min(count, MAX_OCCURRENCES); index += 1) {
    const date = dayjs(start).add(index, unit).format(DATE_FORMAT);
    if (policy.paymentsStoppedOn && date >= policy.paymentsStoppedOn) break;
    dates.push(date);
    if (renewing && date >= today) break;
  }
  return dates;
}

/**
 * The resolved end of cover, or null when open-ended (lifelong, an age without a birthday, or a
 * policy still renewing). A renewal that was stopped covers through the period of its last premium.
 */
export function coverageEnd(
  policy: InsurancePolicy,
  today: string,
  birthDates: BirthDates,
): string | null {
  if (!isRenewing(policy)) {
    return resolvePolicyTime(
      policy.coverageUntil,
      birthDateOf(policy, birthDates),
    );
  }
  const dates = policy.paymentsStoppedOn ? paymentDates(policy, today) : [];
  const last = dates[dates.length - 1];
  return last
    ? dayjs(last)
        .add(1, paymentUnit(policy))
        .subtract(1, "day")
        .format(DATE_FORMAT)
    : null;
}

/** Ended by status, or because its cover ran out before today. */
export function isPolicyEnded(
  policy: InsurancePolicy,
  today: string,
  birthDates: BirthDates,
): boolean {
  if (TERMINAL_STATUSES.includes(policy.status)) return true;
  const until = coverageEnd(policy, today, birthDates);
  return until !== null && until < today;
}

export interface PaymentProgress {
  paidDates: string[];
  /** Premiums still to pay, from today on; none once the policy ended or is marked paid up. */
  upcomingDates: string[];
  paidCount: number;
  /** Paid plus still to pay. */
  totalCount: number;
  paidAmount: number;
  remainingAmount: number;
  nextPaymentDate: string | null;
}

export function paymentProgress(
  policy: InsurancePolicy,
  today: string,
  birthDates: BirthDates,
): PaymentProgress {
  const dates = paymentDates(policy, today);
  const paidDates = dates.filter((date) => date < today);
  const stillPaying =
    policy.status === "active" && !isPolicyEnded(policy, today, birthDates);
  const upcomingDates = stillPaying
    ? dates.filter((date) => date >= today)
    : [];
  return {
    paidDates,
    upcomingDates,
    paidCount: paidDates.length,
    totalCount: paidDates.length + upcomingDates.length,
    paidAmount: paidDates.length * policy.premium,
    remainingAmount: upcomingDates.length * policy.premium,
    nextPaymentDate: upcomingDates[0] ?? null,
  };
}

/** Share of the premiums already paid, as a whole percentage (0 when nothing is scheduled). */
export function paidPercent(progress: PaymentProgress): number {
  if (progress.totalCount === 0) return 0;
  return Math.round((progress.paidCount / progress.totalCount) * 100);
}

/**
 * What the list shows: a terminal stored status as-is, `expired` once cover ran out, `paidUp` once
 * nothing is left to pay, otherwise `active` (still paying).
 */
export function effectiveStatus(
  policy: InsurancePolicy,
  today: string,
  birthDates: BirthDates,
): PolicyStatus {
  if (TERMINAL_STATUSES.includes(policy.status)) return policy.status;
  if (isPolicyEnded(policy, today, birthDates)) return "expired";
  return paymentProgress(policy, today, birthDates).upcomingDates.length > 0
    ? "active"
    : "paidUp";
}

export function isInactiveStatus(status: PolicyStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/** Payout days of one plan from its start through `until` (inclusive). */
export function payoutDates(
  plan: PayoutPlan,
  start: string,
  until: string,
): string[] {
  if (plan.frequency === "once") return start <= until ? [start] : [];
  const unit = plan.frequency === "monthly" ? "month" : "year";
  const limit = Math.min(plan.times ?? MAX_OCCURRENCES, MAX_OCCURRENCES);
  const dates: string[] = [];
  for (let index = 0; index < limit; index += 1) {
    const date = dayjs(start).add(index, unit).format(DATE_FORMAT);
    if (date > until) break;
    dates.push(date);
  }
  return dates;
}

/** When the policy first pays out: the earliest plan start, as a date and/or the insured's age. */
export function earliestPayout(
  policy: InsurancePolicy,
  birthDates: BirthDates,
): PolicyTime | null {
  const birthDate = birthDateOf(policy, birthDates);
  const starts = policy.payouts.map((plan) =>
    resolveTimeForDisplay(plan.start, birthDate),
  );
  const dated = starts
    .filter((start) => start.date !== null)
    .sort((a, b) => a.date!.localeCompare(b.date!));
  if (dated.length > 0) return dated[0];
  const aged = starts
    .filter((start) => start.age !== null)
    .sort((a, b) => a.age! - b.age!);
  return aged[0] ?? null;
}

export interface UpcomingPayment {
  date: string;
  policy: InsurancePolicy;
  amount: number;
}

/** Premiums due from today until a year from now, soonest first. */
export function upcomingPayments(
  policies: InsurancePolicy[],
  today: string,
  birthDates: BirthDates,
): UpcomingPayment[] {
  const end = oneYearAfter(today);
  return policies
    .flatMap((policy) =>
      paymentProgress(policy, today, birthDates)
        .upcomingDates.filter((date) => date < end)
        .map((date) => ({ date, policy, amount: policy.premium })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));
}

export type UpcomingPayoutKind = "once" | "starts" | "continues";

export interface UpcomingPayout {
  date: string;
  policy: InsurancePolicy;
  plan: PayoutPlan;
  /** `starts`: a periodic payout begins; `continues`: the next payment of one already running. */
  kind: UpcomingPayoutKind;
}

export interface PayoutOutlook {
  upcoming: UpcomingPayout[];
  /** Plans given as an age whose insured has no birth date yet, so they can't be placed. */
  undated: { policy: InsurancePolicy; plan: PayoutPlan }[];
}

/** Payouts from today until a year from now: one line per plan, soonest first. */
export function payoutOutlook(
  policies: InsurancePolicy[],
  today: string,
  birthDates: BirthDates,
): PayoutOutlook {
  const end = oneYearAfter(today);
  const upcoming: UpcomingPayout[] = [];
  const undated: PayoutOutlook["undated"] = [];
  for (const policy of policies) {
    if (isPolicyEnded(policy, today, birthDates)) continue;
    for (const plan of policy.payouts) {
      const start = resolvePolicyTime(
        plan.start,
        birthDateOf(policy, birthDates),
      );
      if (start === null) {
        undated.push({ policy, plan });
        continue;
      }
      const next = payoutDates(plan, start, end).find(
        (date) => date >= today && date < end,
      );
      if (!next) continue;
      const kind: UpcomingPayoutKind =
        plan.frequency === "once"
          ? "once"
          : next === start
            ? "starts"
            : "continues";
      upcoming.push({ date: next, policy, plan, kind });
    }
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return { upcoming, undated };
}

export interface NamedTotal {
  name: string;
  amount: number;
}

export interface YearTotal {
  year: number;
  paid: number;
  planned: number;
}

export interface InsuranceStats {
  currency: string;
  paidTotal: number;
  remainingTotal: number;
  nextYearTotal: number;
  byYear: YearTotal[];
  byCompany: NamedTotal[];
  byInsured: NamedTotal[];
  /** Policy currencies with no FX rate; their amounts are left out of every total. */
  missingCurrencies: string[];
}

/** Base-currency value of an amount, or null when the currency has no rate. */
export function toBaseCurrency(
  amount: number,
  currency: string,
  fx: FinanceFx,
): number | null {
  const code = currency.trim().toUpperCase();
  if (code === fx.baseCurrency) return amount;
  const rate = fx.rates[code];
  return rate === undefined ? null : amount * rate;
}

function addTo(totals: Map<string, number>, name: string, amount: number) {
  totals.set(name, (totals.get(name) ?? 0) + amount);
}

function sortedTotals(totals: Map<string, number>): NamedTotal[] {
  return [...totals.entries()]
    .map(([name, amount]) => ({ name, amount }))
    .sort((a, b) => b.amount - a.amount || a.name.localeCompare(b.name));
}

/** Premium totals in the base currency: paid so far, still to pay, per year, company and person. */
export function insuranceStats(
  policies: InsurancePolicy[],
  today: string,
  birthDates: BirthDates,
  fx: FinanceFx,
): InsuranceStats {
  const end = oneYearAfter(today);
  const years = new Map<number, YearTotal>();
  const byCompany = new Map<string, number>();
  const byInsured = new Map<string, number>();
  const missing = new Set<string>();
  let paidTotal = 0;
  let remainingTotal = 0;
  let nextYearTotal = 0;

  const yearOf = (date: string) => {
    const year = Number(date.slice(0, 4));
    const total = years.get(year) ?? { year, paid: 0, planned: 0 };
    years.set(year, total);
    return total;
  };

  for (const policy of policies) {
    const premium = toBaseCurrency(policy.premium, policy.currency, fx);
    if (premium === null) {
      missing.add(policy.currency.trim().toUpperCase());
      continue;
    }
    const progress = paymentProgress(policy, today, birthDates);
    const paid = progress.paidCount * premium;
    paidTotal += paid;
    remainingTotal += progress.upcomingDates.length * premium;
    nextYearTotal +=
      progress.upcomingDates.filter((date) => date < end).length * premium;
    for (const date of progress.paidDates) yearOf(date).paid += premium;
    for (const date of progress.upcomingDates) yearOf(date).planned += premium;
    addTo(byCompany, policy.company.trim() || "-", paid);
    addTo(byInsured, policy.insured.trim() || "-", paid);
  }

  return {
    currency: fx.baseCurrency,
    paidTotal,
    remainingTotal,
    nextYearTotal,
    byYear: [...years.values()].sort((a, b) => a.year - b.year),
    byCompany: sortedTotals(byCompany),
    byInsured: sortedTotals(byInsured),
    missingCurrencies: [...missing].sort(),
  };
}

/** Everything the list and detail views derive from one policy on a given day. */
export interface PolicySummary {
  policy: InsurancePolicy;
  status: PolicyStatus;
  inactive: boolean;
  progress: PaymentProgress;
  /**
   * End of cover, with an age resolved to a date where the birthday is known; for a renewing policy,
   * the end of its last period once renewal stopped, else open.
   */
  coverageUntil: PolicyTime;
  earliestPayout: PolicyTime | null;
}

export function summarizePolicy(
  policy: InsurancePolicy,
  today: string,
  birthDates: BirthDates,
): PolicySummary {
  const status = effectiveStatus(policy, today, birthDates);
  return {
    policy,
    status,
    inactive: isInactiveStatus(status),
    progress: paymentProgress(policy, today, birthDates),
    coverageUntil: isRenewing(policy)
      ? { date: coverageEnd(policy, today, birthDates), age: null }
      : resolveTimeForDisplay(
          policy.coverageUntil,
          birthDateOf(policy, birthDates),
        ),
    earliestPayout: earliestPayout(policy, birthDates),
  };
}
