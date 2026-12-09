/**
 * What the printable insurance report (PDF export) shows, as data: policies grouped by the person
 * they cover, and each policy's facts as label / value pairs with the empty ones left out, so the
 * page reads like a summary rather than a form.
 */

import { t, tp } from "@/i18n";
import {
  describeCoverageUntil,
  describePaymentPlan,
  describeProgress,
  formatDay,
  formatMoney,
  formatPayoutAmount,
  formatPolicyTime,
} from "./logic";
import { resolveTimeForDisplay, type PolicySummary } from "./schedule";

export interface ReportGroup {
  /** The insured person, or "" for policies that don't name one. */
  insured: string;
  summaries: PolicySummary[];
}

/** Policies by insured person (A–Z, unnamed last), each group in force first, then by name. */
export function reportGroups(summaries: PolicySummary[]): ReportGroup[] {
  const groups = new Map<string, PolicySummary[]>();
  for (const summary of summaries) {
    const insured = summary.policy.insured.trim();
    groups.set(insured, [...(groups.get(insured) ?? []), summary]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (!a ? 1 : !b ? -1 : a.localeCompare(b)))
    .map(([insured, members]) => ({
      insured,
      summaries: [...members].sort(
        (a, b) =>
          Number(a.inactive) - Number(b.inactive) ||
          a.policy.name.localeCompare(b.policy.name),
      ),
    }));
}

export interface ReportFact {
  label: string;
  value: string;
}

export interface ReportListRow {
  id: string;
  when: string;
  what: string;
  note: string;
}

export interface ReportList {
  label: string;
  rows: ReportListRow[];
}

const rate = (value: number | null) => (value === null ? "" : `${value}%`);

/** The policy's facts worth printing, in reading order; blanks are dropped. */
export function policyFacts(summary: PolicySummary): ReportFact[] {
  const { policy, progress } = summary;
  const money = (amount: number) => formatMoney(amount, policy.currency);
  const contract = policy.eContract
    ? policy.eContract.type === "link"
      ? policy.eContract.url
      : policy.eContract.file.name
    : "";
  const surrenderValue =
    policy.surrenderValue === null
      ? ""
      : policy.surrenderValueDate
        ? t("insurance.valueAsOf", {
            amount: money(policy.surrenderValue),
            date: formatDay(policy.surrenderValueDate),
          })
        : money(policy.surrenderValue);
  const facts: ReportFact[] = [
    { label: t("insurance.field.policyNumber"), value: policy.policyNumber },
    {
      label: t("insurance.field.type"),
      value: [t(`insurance.type.${policy.type}`), policy.kind]
        .filter(Boolean)
        .join(" · "),
    },
    { label: t("insurance.field.policyholder"), value: policy.policyholder },
    { label: t("insurance.field.beneficiary"), value: policy.beneficiary },
    { label: t("insurance.field.sumInsured"), value: policy.sumInsured },
    { label: t("insurance.field.premium"), value: money(policy.premium) },
    {
      label: t("insurance.field.paymentPlan"),
      value: describePaymentPlan(policy),
    },
    {
      label: t("insurance.field.firstPaymentDate"),
      value: policy.firstPaymentDate ? formatDay(policy.firstPaymentDate) : "",
    },
    { label: t("insurance.progress"), value: describeProgress(summary) },
    {
      label: t("insurance.nextPayment"),
      value: progress.nextPaymentDate
        ? formatDay(progress.nextPaymentDate)
        : "",
    },
    { label: t("insurance.paidTotal"), value: money(progress.paidAmount) },
    {
      label: t("insurance.remainingTotal"),
      value: progress.remainingAmount ? money(progress.remainingAmount) : "",
    },
    {
      label: t("insurance.field.paymentsStoppedOn"),
      value: policy.paymentsStoppedOn
        ? formatDay(policy.paymentsStoppedOn)
        : "",
    },
    {
      label: t("insurance.field.paymentAccount"),
      value: policy.paymentAccount,
    },
    { label: t("insurance.field.channel"), value: policy.channel },
    {
      label: t("insurance.field.coverageUntil"),
      value: describeCoverageUntil(summary),
    },
    {
      label: t("insurance.earliestPayout"),
      value: summary.earliestPayout
        ? formatPolicyTime(summary.earliestPayout)
        : "",
    },
    {
      label: t("insurance.field.guaranteedRate"),
      value: rate(policy.guaranteedRate),
    },
    {
      label: t("insurance.field.expectedRate"),
      value: rate(policy.expectedRate),
    },
    { label: t("insurance.field.surrenderValue"), value: surrenderValue },
    { label: t("insurance.eContract"), value: contract },
    {
      label: t("insurance.field.attachments"),
      value: policy.attachments.map((file) => file.name).join(", "),
    },
  ];
  return facts.filter((fact) => fact.value.trim() !== "");
}

/**
 * Payouts, cash values and claims as short tables; empty ones are left out. Times given as ages print
 * as dates too once the insured's birthday is known.
 */
export function policyLists(
  summary: PolicySummary,
  birthDate: string | undefined,
): ReportList[] {
  const { policy } = summary;
  const money = (amount: number) => formatMoney(amount, policy.currency);
  const time = (value: Parameters<typeof resolveTimeForDisplay>[0]) =>
    formatPolicyTime(resolveTimeForDisplay(value, birthDate));
  const lists: ReportList[] = [
    {
      label: t("insurance.field.payouts"),
      rows: policy.payouts.map((plan) => ({
        id: plan.id,
        when: time(plan.start),
        what: formatPayoutAmount(plan, policy.currency),
        note: plan.note,
      })),
    },
    {
      label: t("insurance.field.cashValues"),
      rows: policy.cashValues.map((point) => ({
        id: point.id,
        when: time(point.at),
        what: money(point.amount),
        note: point.note,
      })),
    },
    {
      label: tp("insurance.claimsCount", policy.claims.length),
      rows: policy.claims.map((claim) => ({
        id: claim.id,
        when: formatDay(claim.date),
        what: money(claim.amount),
        note: claim.description,
      })),
    },
  ];
  return lists.filter((list) => list.rows.length > 0);
}
