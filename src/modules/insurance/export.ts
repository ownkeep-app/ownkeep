/**
 * Every policy as one CSV row for a spreadsheet: the stored fields plus what the schedule derives
 * (status, paid so far, next premium). Dates stay `YYYY-MM-DD` and amounts plain numbers so they
 * sort and sum; lists (payouts, cash values, claims, attachments) fold into one cell each.
 */

import { t } from "@/i18n";
import { toCsv } from "@/lib/csv";
import {
  birthDateOf,
  resolveTimeForDisplay,
  summarizePolicy,
} from "./schedule";
import { formatPayoutAmount } from "./logic";
import type { BirthDates, InsurancePolicy, PolicyTime } from "./types";

/** Joins the entries of a list folded into one cell. */
const LIST_SEPARATOR = "; ";

const numberText = (value: number | null): string =>
  value === null ? "" : String(value);

/** "2040-01-01", "60岁" or "2040-01-01（60岁）"; blank when neither is known. */
function timeText(time: PolicyTime): string {
  if (time.date && time.age !== null) {
    return t("insurance.dateAtAge", { date: time.date, age: time.age });
  }
  if (time.date) return time.date;
  if (time.age !== null) return t("insurance.atAge", { age: time.age });
  return "";
}

const withNote = (text: string, note: string) =>
  note.trim() ? `${text} (${note.trim()})` : text;

interface Column {
  header: string;
  value: (row: RowContext) => string;
}

interface RowContext {
  policy: InsurancePolicy;
  summary: ReturnType<typeof summarizePolicy>;
  birthDate: string | undefined;
}

function coverageUntilText({ policy, summary }: RowContext): string {
  const end = timeText(summary.coverageUntil);
  if (end) return end;
  return policy.renewal === "none"
    ? t("insurance.lifelong")
    : t(`insurance.renewalShort.${policy.renewal}`);
}

/** Built per export so the headers follow the active UI language. */
function columns(): Column[] {
  return [
    { header: t("insurance.field.name"), value: ({ policy }) => policy.name },
    {
      header: t("insurance.field.policyNumber"),
      value: ({ policy }) => policy.policyNumber,
    },
    {
      header: t("insurance.field.company"),
      value: ({ policy }) => policy.company,
    },
    {
      header: t("insurance.field.type"),
      value: ({ policy }) => t(`insurance.type.${policy.type}`),
    },
    { header: t("insurance.field.kind"), value: ({ policy }) => policy.kind },
    {
      header: t("insurance.export.status"),
      value: ({ summary }) => t(`insurance.status.${summary.status}`),
    },
    {
      header: t("insurance.field.policyholder"),
      value: ({ policy }) => policy.policyholder,
    },
    {
      header: t("insurance.field.insured"),
      value: ({ policy }) => policy.insured,
    },
    {
      header: t("insurance.field.beneficiary"),
      value: ({ policy }) => policy.beneficiary,
    },
    {
      header: t("insurance.field.sumInsured"),
      value: ({ policy }) => policy.sumInsured,
    },
    {
      header: t("insurance.field.coverage"),
      value: ({ policy }) => policy.coverage,
    },
    {
      header: t("insurance.field.premium"),
      value: ({ policy }) => String(policy.premium),
    },
    {
      header: t("field.currency"),
      value: ({ policy }) => policy.currency,
    },
    {
      header: t("insurance.field.frequency"),
      value: ({ policy }) =>
        t(`insurance.frequency.${policy.paymentFrequency}`),
    },
    {
      header: t("insurance.field.paymentYears"),
      value: ({ policy }) =>
        policy.renewal === "none" ? String(policy.paymentYears) : "",
    },
    {
      header: t("insurance.field.renewal"),
      value: ({ policy }) => t(`insurance.renewal.${policy.renewal}`),
    },
    {
      header: t("insurance.field.firstPaymentDate"),
      value: ({ policy }) => policy.firstPaymentDate,
    },
    {
      header: t("insurance.field.paymentsStoppedOn"),
      value: ({ policy }) => policy.paymentsStoppedOn,
    },
    {
      header: t("insurance.field.paymentAccount"),
      value: ({ policy }) => policy.paymentAccount,
    },
    {
      header: t("insurance.field.channel"),
      value: ({ policy }) => policy.channel,
    },
    {
      header: t("insurance.export.paidCount"),
      value: ({ summary }) => String(summary.progress.paidCount),
    },
    {
      header: t("insurance.paidTotal"),
      value: ({ summary }) => String(summary.progress.paidAmount),
    },
    {
      header: t("insurance.remainingTotal"),
      value: ({ summary }) => String(summary.progress.remainingAmount),
    },
    {
      header: t("insurance.nextPayment"),
      value: ({ summary }) => summary.progress.nextPaymentDate ?? "",
    },
    {
      header: t("insurance.field.coverageUntil"),
      value: coverageUntilText,
    },
    {
      header: t("insurance.earliestPayout"),
      value: ({ summary }) =>
        summary.earliestPayout ? timeText(summary.earliestPayout) : "",
    },
    {
      header: t("insurance.field.guaranteedRate"),
      value: ({ policy }) => numberText(policy.guaranteedRate),
    },
    {
      header: t("insurance.field.expectedRate"),
      value: ({ policy }) => numberText(policy.expectedRate),
    },
    {
      header: t("insurance.field.surrenderValue"),
      value: ({ policy }) => numberText(policy.surrenderValue),
    },
    {
      header: t("insurance.field.surrenderValueDate"),
      value: ({ policy }) => policy.surrenderValueDate,
    },
    {
      header: t("insurance.field.payouts"),
      value: ({ policy, birthDate }) =>
        policy.payouts
          .map((plan) =>
            withNote(
              `${timeText(resolveTimeForDisplay(plan.start, birthDate))} ${formatPayoutAmount(plan, policy.currency)}`,
              plan.note,
            ),
          )
          .join(LIST_SEPARATOR),
    },
    {
      header: t("insurance.field.cashValues"),
      value: ({ policy, birthDate }) =>
        policy.cashValues
          .map((point) =>
            withNote(
              `${timeText(resolveTimeForDisplay(point.at, birthDate))}: ${point.amount}`,
              point.note,
            ),
          )
          .join(LIST_SEPARATOR),
    },
    {
      header: t("insurance.field.claims"),
      value: ({ policy }) =>
        policy.claims
          .map((claim) =>
            withNote(`${claim.date}: ${claim.amount}`, claim.description),
          )
          .join(LIST_SEPARATOR),
    },
    {
      header: t("insurance.eContract"),
      value: ({ policy }) =>
        !policy.eContract
          ? ""
          : policy.eContract.type === "link"
            ? policy.eContract.url
            : policy.eContract.file.name,
    },
    {
      header: t("insurance.field.attachments"),
      value: ({ policy }) =>
        policy.attachments.map((file) => file.name).join(LIST_SEPARATOR),
    },
    { header: t("field.notes"), value: ({ policy }) => policy.notes },
  ];
}

/** The CSV text of `policies`, one row each after a header row, in the order given. */
export function insuranceCsv(
  policies: InsurancePolicy[],
  today: string,
  birthDates: BirthDates,
): string {
  const table = columns();
  const rows = policies.map((policy) => {
    const context: RowContext = {
      policy,
      summary: summarizePolicy(policy, today, birthDates),
      birthDate: birthDateOf(policy, birthDates),
    };
    return table.map((column) => column.value(context));
  });
  return toCsv([table.map((column) => column.header), ...rows]);
}

/** Suggested file name, e.g. `insurance-policies-2026-12-09.csv`. */
export const insuranceCsvFileName = (today: string) =>
  `insurance-policies-${today}.csv`;

/** Suggested PDF report name, e.g. `insurance-policies-2026-12-09.pdf`. */
export const insurancePdfFileName = (today: string) =>
  `insurance-policies-${today}.pdf`;
