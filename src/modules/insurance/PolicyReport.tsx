import type { CSSProperties, ReactNode } from "react";

import { BrandMark } from "@/components/BrandMark";
import { APP_WEBSITE } from "@/components/about";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { formatDay, formatMoney } from "./logic";
import { policyFacts, policyLists, reportGroups } from "./report";
import {
  birthDateOf,
  type InsuranceStats,
  type PolicySummary,
  type UpcomingPayment,
} from "./schedule";
import type { BirthDates, PolicyStatus } from "./types";

/** "ownkeep.app", as printed under the logo. */
const WEBSITE_LABEL = APP_WEBSITE.replace(/^https?:\/\//, "");

/** The brand's warm gradient (`brand/mark.svg`), as a thin accent strip. */
const BRAND_STRIP =
  "bg-[linear-gradient(90deg,#FFC25B_0%,#FF8A4B_50%,#FF5B6C_100%)]";

/** One accent per total, left to right: brand indigo, the mark's orange and rose, then green. */
const TOTAL_ACCENTS = ["#5B6CFF", "#FF8A4B", "#FF5B6C", "#10B981"];

/** Paying reads green, paid up blue, and an ended policy grey. */
const STATUS_TONE: Record<PolicyStatus, string> = {
  active: "border-emerald-200 bg-emerald-50 text-emerald-800",
  paidUp: "border-sky-200 bg-sky-50 text-sky-800",
  claimed: "border-neutral-300 bg-neutral-100 text-neutral-600",
  expired: "border-neutral-300 bg-neutral-100 text-neutral-600",
  surrendered: "border-neutral-300 bg-neutral-100 text-neutral-600",
};

/**
 * The printable insurance report behind Export PDF: a branded header, totals, every policy at a
 * glance and the premiums due in the next year, then each policy in full from page 2, grouped by
 * the person it covers. Fixed print colours (not the theme's), so a dark-mode app still exports a
 * light page; backgrounds print because of `print-color-adjust: exact`. Files are listed by name
 * only. Shown by the print stylesheet alone (`.print-report` in `styles.css`).
 */
export function PolicyReport({
  summaries,
  stats,
  upcoming,
  birthDates,
  today,
}: {
  summaries: PolicySummary[];
  stats: InsuranceStats;
  upcoming: UpcomingPayment[];
  birthDates: BirthDates;
  today: string;
}) {
  const { t, tp } = useT();
  const groups = reportGroups(summaries);
  const inForce = summaries.filter((summary) => !summary.inactive).length;
  const base = (amount: number) => formatMoney(amount, stats.currency);
  const totals = [
    { label: t("insurance.stats.paid"), value: base(stats.paidTotal) },
    {
      label: t("insurance.stats.remaining"),
      value: base(stats.remainingTotal),
    },
    { label: t("insurance.stats.nextYear"), value: base(stats.nextYearTotal) },
    {
      label: t("insurance.stats.policies"),
      value: t("insurance.stats.policiesValue", {
        inForce,
        total: summaries.length,
      }),
    },
  ];

  return (
    <article
      className="print-report bg-white text-[10pt] leading-snug text-neutral-900 [print-color-adjust:exact]"
      data-testid="policy-report"
    >
      <header className="overflow-hidden rounded-lg bg-[#1B1F3B] text-white">
        <div className="px-5 pb-4 pt-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BrandMark className="h-6 w-6" />
              <span className="text-[11pt] font-semibold tracking-tight">
                OwnKeep
              </span>
            </div>
            <span className="text-[9pt] text-white/70">{WEBSITE_LABEL}</span>
          </div>
          <h1 className="mt-4 text-[20pt] font-bold tracking-tight">
            {t("insurance.report.title")}
          </h1>
          <p className="mt-0.5 text-white/70">
            {t("insurance.report.exportedOn", { date: formatDay(today) })} ·{" "}
            {tp("insurance.count", summaries.length, { inForce })}
          </p>
        </div>
        <div className={cn("h-1", BRAND_STRIP)} />
      </header>

      <dl className="mt-4 grid grid-cols-4 gap-2.5">
        {totals.map((total, index) => (
          <div
            className="rounded-md border border-[#E3E6FF] border-t-[3px] bg-[#F7F8FF] px-3 py-2"
            key={total.label}
            style={{ borderTopColor: TOTAL_ACCENTS[index] } as CSSProperties}
          >
            <dt className="text-[8.5pt] text-neutral-500">{total.label}</dt>
            <dd className="mt-0.5 text-[13pt] font-semibold tabular-nums text-[#1B1F3B]">
              {total.value}
            </dd>
          </div>
        ))}
      </dl>
      {stats.missingCurrencies.length > 0 ? (
        <p className="mt-1 text-[8.5pt] text-neutral-600">
          {t("insurance.stats.missingFx", {
            currencies: stats.missingCurrencies.join(", "),
          })}
        </p>
      ) : null}

      <Section title={t("insurance.report.overview")}>
        <Table
          head={[
            t("insurance.field.name"),
            t("insurance.field.insured"),
            t("insurance.field.company"),
            t("insurance.export.status"),
            t("insurance.field.premium"),
            t("insurance.nextPayment"),
          ]}
          rows={groups.flatMap((group) =>
            group.summaries.map(({ policy, status, progress, inactive }) => ({
              key: policy.id,
              muted: inactive,
              cells: [
                <span className="font-medium" key="name">
                  {policy.name}
                </span>,
                policy.insured,
                policy.company,
                <StatusPill key="status" status={status} />,
                <span className="whitespace-nowrap" key="premium">
                  {formatMoney(policy.premium, policy.currency)} ·{" "}
                  {t(`insurance.frequency.${policy.paymentFrequency}`)}
                </span>,
                <span className="whitespace-nowrap" key="next">
                  {progress.nextPaymentDate
                    ? formatDay(progress.nextPaymentDate)
                    : ""}
                </span>,
              ],
            })),
          )}
        />
      </Section>

      <Section title={t("insurance.schedule.payments")}>
        {upcoming.length === 0 ? (
          <p className="text-neutral-600">
            {t("insurance.schedule.noPayments")}
          </p>
        ) : (
          <Table
            foot={[
              t("insurance.report.total"),
              "",
              "",
              base(stats.nextYearTotal),
            ]}
            head={[
              t("insurance.report.date"),
              t("insurance.field.name"),
              t("insurance.field.insured"),
              t("insurance.field.premium"),
            ]}
            rows={upcoming.map(({ date, policy, amount }) => ({
              key: `${policy.id}-${date}`,
              cells: [
                formatDay(date),
                policy.name,
                policy.insured,
                formatMoney(amount, policy.currency),
              ],
            }))}
          />
        )}
      </Section>

      <Section newPage title={t("insurance.report.details")}>
        {groups.map((group) => (
          <div className="mt-3" key={group.insured}>
            <h3 className="flex items-center gap-2 rounded-md bg-[#EEF0FF] px-3 py-1.5 text-[11pt] font-semibold text-[#2A3290] [break-after:avoid]">
              {group.insured
                ? t("insurance.report.insured", { name: group.insured })
                : t("insurance.report.noInsured")}
            </h3>
            {group.summaries.map((summary) => (
              <PolicyCard
                birthDate={birthDateOf(summary.policy, birthDates)}
                key={summary.policy.id}
                summary={summary}
              />
            ))}
          </div>
        ))}
      </Section>

      <footer className="mt-6 flex items-center justify-center gap-1.5 border-t border-[#E3E6FF] pt-3 text-[8.5pt] text-neutral-500">
        <BrandMark className="h-3.5 w-3.5" />
        <span>
          {t("insurance.report.madeWith")} · {WEBSITE_LABEL}
        </span>
      </footer>
    </article>
  );
}

function StatusPill({ status }: { status: PolicyStatus }) {
  const { t } = useT();
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-full border px-2 text-[8.5pt]",
        STATUS_TONE[status],
      )}
    >
      {t(`insurance.status.${status}`)}
    </span>
  );
}

function PolicyCard({
  summary,
  birthDate,
}: {
  summary: PolicySummary;
  birthDate: string | undefined;
}) {
  const { t } = useT();
  const { policy, status } = summary;
  return (
    <section
      className="mt-2.5 overflow-hidden rounded-lg border border-[#E3E6FF] [break-inside:avoid]"
      data-testid="policy-report-card"
    >
      <header className="flex items-baseline gap-2 border-b border-[#E3E6FF] bg-[#F7F8FF] px-3 py-1.5">
        <h4 className="text-[11pt] font-semibold text-[#1B1F3B]">
          {policy.name}
        </h4>
        <span className="text-neutral-500">{policy.company}</span>
        <span className="ml-auto">
          <StatusPill status={status} />
        </span>
      </header>
      <div className="px-3 pb-2.5 pt-2">
        {/* Label above value: long labels ("Paid from (card / account)") never squeeze the value. */}
        <dl className="grid grid-cols-3 gap-x-4 gap-y-1.5">
          {policyFacts(summary).map((fact) => (
            <div className="min-w-0" key={fact.label}>
              <dt className="text-[8pt] text-neutral-500">{fact.label}</dt>
              <dd className="break-words">{fact.value}</dd>
            </div>
          ))}
        </dl>
        {policy.coverage ? (
          <Prose label={t("insurance.field.coverage")} text={policy.coverage} />
        ) : null}
        {policyLists(summary, birthDate).map((list) => (
          <div className="mt-2" key={list.label}>
            <p className="text-[8pt] text-neutral-500">{list.label}</p>
            <ul className="mt-0.5 rounded-md bg-[#FAFAFD] px-2 py-1">
              {list.rows.map((row) => (
                <li className="flex gap-3" key={row.id}>
                  <span className="w-40 shrink-0">{row.when}</span>
                  <span className="font-medium">{row.what}</span>
                  <span className="text-neutral-600">{row.note}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
        {policy.notes.trim() ? (
          <Prose label={t("field.notes")} text={policy.notes} />
        ) : null}
      </div>
    </section>
  );
}

function Prose({ label, text }: { label: string; text: string }) {
  return (
    <div className="mt-2">
      <p className="text-[8pt] text-neutral-500">{label}</p>
      <p className="whitespace-pre-wrap">{text}</p>
    </div>
  );
}

function Section({
  title,
  newPage = false,
  children,
}: {
  title: string;
  /** Start on a fresh page, so the overview pages stand on their own. */
  newPage?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={newPage ? "[break-before:page]" : "mt-6"}>
      <h2 className="mb-2 flex items-center gap-2 text-[13pt] font-bold text-[#1B1F3B] [break-after:avoid]">
        <span aria-hidden className="h-4 w-1 rounded-full bg-[#5B6CFF]" />
        {title}
      </h2>
      {children}
    </section>
  );
}

function Table({
  head,
  rows,
  foot,
}: {
  head: string[];
  rows: { key: string; cells: ReactNode[]; muted?: boolean }[];
  foot?: string[];
}) {
  return (
    <div className="overflow-hidden rounded-lg border border-[#E3E6FF]">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="bg-[#EEF0FF] text-[#2A3290]">
            {head.map((cell) => (
              <th
                className="whitespace-nowrap px-2 py-1.5 font-semibold"
                key={cell}
              >
                {cell}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr
              className={cn(
                "border-t border-[#EEF0F6] even:bg-[#FAFAFD]",
                row.muted && "text-neutral-400",
              )}
              key={row.key}
            >
              {row.cells.map((cell, index) => (
                <td className="px-2 py-1 align-top" key={index}>
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        {foot ? (
          <tfoot>
            <tr className="border-t border-[#E3E6FF] bg-[#EEF0FF] font-semibold text-[#2A3290]">
              {foot.map((cell, index) => (
                <td className="px-2 py-1.5" key={index}>
                  {cell}
                </td>
              ))}
            </tr>
          </tfoot>
        ) : null}
      </table>
    </div>
  );
}
