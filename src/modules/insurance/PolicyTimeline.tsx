import dayjs from "dayjs";

import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { DetailTooltip, type TooltipDetail } from "./DetailTooltip";
import { describeCoverageUntil, formatDay, formatPolicyTime } from "./logic";
import { lineSwatch, MARK } from "./marks";
import { isRenewing, paidPercent, type PolicySummary } from "./schedule";
import {
  axisYears,
  DUE_SOON_DAYS,
  OPEN_END_START,
  positionOf,
  type PolicyTimeline,
  type TimelineScale,
} from "./timeline";

/** Year labels closer than this (in percent) to the "today" label are dropped so they don't overlap. */
const TODAY_LABEL_CLEARANCE = 7;

const centered = "absolute top-1/2 -translate-x-1/2 -translate-y-1/2";
const spanning = "absolute top-1/2 -translate-y-1/2";

function Span({
  className,
  from,
  to,
}: {
  className: string;
  from: number;
  to: number;
}) {
  return (
    <span
      className={cn(spanning, className)}
      // At least a sliver, so a policy with one premium paid still shows it.
      style={{ left: `${from}%`, width: `max(${to - from}%, 2px)` }}
    />
  );
}

function Point({ className, at }: { className: string; at: number }) {
  return (
    <span className={cn(centered, className)} style={{ left: `${at}%` }} />
  );
}

/** The year labels, "today" and the lifelong end above the timeline column. */
export function TimelineAxis({
  scale,
  today,
}: {
  scale: TimelineScale;
  today: string;
}) {
  const { t } = useT();
  const todayAt = positionOf(scale, today);
  const years = axisYears(scale).filter(
    (year) =>
      Math.abs(positionOf(scale, `${year}-01-01`) - todayAt) >
      TODAY_LABEL_CLEARANCE,
  );
  return (
    <div
      aria-hidden="true"
      className="relative h-4 text-[11px] font-normal normal-case tabular-nums text-muted-foreground"
    >
      {years.map((year) => (
        <span
          className="absolute -translate-x-1/2"
          key={year}
          style={{ left: `${positionOf(scale, `${year}-01-01`)}%` }}
        >
          {year}
        </span>
      ))}
      <span
        className="absolute -translate-x-1/2 text-foreground"
        style={{ left: `${todayAt}%` }}
      >
        {t("insurance.timeline.today")}
      </span>
      {scale.openEnded ? (
        <span className="absolute right-0">{t("insurance.lifelong")}</span>
      ) : null}
    </div>
  );
}

function inDays(days: number, t: ReturnType<typeof useT>["t"]): string {
  return days === 0
    ? t("insurance.timeline.today")
    : t("insurance.timeline.inDays", { days });
}

function coverEndLabel(
  summary: PolicySummary,
  t: ReturnType<typeof useT>["t"],
): string {
  const { date, age } = summary.coverageUntil;
  if (age !== null) return t("insurance.atAge", { age });
  if (date) return String(dayjs(date).year());
  return describeCoverageUntil(summary);
}

/**
 * One policy on the shared timeline: paid premiums (solid), premiums still to pay (faint), cover after
 * that (a line, dashed off the end when lifelong), the next premium (a ring, amber when due soon), the
 * first payout (a diamond) and today. The exact days are in the tooltip.
 */
export function PolicyTimelineCell({
  summary,
  timeline,
  scale,
  today,
}: {
  summary: PolicySummary;
  timeline: PolicyTimeline | null;
  scale: TimelineScale;
  today: string;
}) {
  const { t } = useT();
  if (!timeline) return <span className="text-muted-foreground">-</span>;

  const { progress } = summary;
  const at = (day: string | null) => positionOf(scale, day);
  const dueSoon =
    timeline.dueInDays !== null && timeline.dueInDays <= DUE_SOON_DAYS;
  const nextMark = cn(MARK.next, dueSoon ? MARK.nextSoon : MARK.nextLater);
  const coverEnd = at(timeline.coverageEnd);
  const lifelong = timeline.coverageEnd === null;
  const coverSolidTo = lifelong
    ? Math.max(at(timeline.paymentEnd), OPEN_END_START)
    : coverEnd;
  const renewing = isRenewing(summary.policy);
  // A renewing policy has no total to count towards, only the premiums paid so far.
  const count = renewing
    ? t("insurance.progressCount", { paid: progress.paidCount })
    : t("insurance.progressValue", {
        paid: progress.paidCount,
        total: progress.totalCount,
      });

  const details: TooltipDetail[] = [
    {
      mark: lineSwatch(MARK.paid),
      label: t("insurance.field.firstPaymentDate"),
      value: formatDay(timeline.start),
    },
    {
      mark: lineSwatch(MARK.paid),
      label: t("insurance.progress"),
      value: renewing ? count : `${count} · ${paidPercent(progress)}%`,
    },
    ...(timeline.nextPayment && timeline.dueInDays !== null
      ? [
          {
            mark: nextMark,
            label: t("insurance.nextPayment"),
            value: `${formatDay(timeline.nextPayment)} · ${inDays(timeline.dueInDays, t)}`,
          },
        ]
      : []),
    ...(renewing
      ? []
      : [
          {
            mark: lineSwatch(MARK.toPay),
            label: t("insurance.timeline.paymentEnd"),
            value: formatDay(timeline.paymentEnd),
          },
        ]),
    {
      mark: MARK.payout,
      label: t("insurance.earliestPayout"),
      value: summary.earliestPayout
        ? formatPolicyTime(summary.earliestPayout)
        : "-",
    },
    {
      mark: lineSwatch(lifelong ? MARK.lifelong : MARK.cover),
      label: t("insurance.field.coverageUntil"),
      value: describeCoverageUntil(summary),
    },
  ];

  return (
    <DetailTooltip
      details={details}
      testId="policy-timeline"
      title={summary.policy.name}
    >
      <div className="relative h-5">
        {lifelong ? (
          <>
            <Span
              className={MARK.cover}
              from={at(timeline.paymentEnd)}
              to={coverSolidTo}
            />
            <Span className={MARK.lifelong} from={coverSolidTo} to={100} />
          </>
        ) : (
          <>
            <Span
              className={MARK.cover}
              from={at(timeline.paymentEnd)}
              to={coverEnd}
            />
            <Point className="h-2.5 w-px bg-foreground/60" at={coverEnd} />
          </>
        )}
        <Span
          className={MARK.toPay}
          from={at(timeline.start)}
          to={at(timeline.paymentEnd)}
        />
        <Span
          className={MARK.paid}
          from={at(timeline.start)}
          to={at(timeline.paidUntil)}
        />
        <Point className="h-full w-px bg-foreground/50" at={at(today)} />
        {timeline.nextPayment ? (
          <Point className={nextMark} at={at(timeline.nextPayment)} />
        ) : null}
        {timeline.payout ? (
          <Point className={MARK.payout} at={at(timeline.payout)} />
        ) : null}
      </div>
      <div className="flex justify-between gap-2 text-xs tabular-nums text-muted-foreground">
        <span className="truncate">
          {summary.status === "paidUp" ? (
            <span className="text-emerald-700 dark:text-emerald-300">
              {t("insurance.status.paidUp")}
            </span>
          ) : (
            count
          )}
          {dueSoon && timeline.dueInDays !== null ? (
            <span className="text-amber-700 dark:text-amber-300">
              {` · ${inDays(timeline.dueInDays, t)}`}
            </span>
          ) : null}
        </span>
        <span className="shrink-0">{coverEndLabel(summary, t)}</span>
      </div>
    </DetailTooltip>
  );
}
