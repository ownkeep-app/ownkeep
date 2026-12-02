/**
 * Where a policy's key days sit on the shared timeline of the policies table: first premium, how far
 * the paid premiums reach, when paying ends, the next premium, first payout and end of cover.
 *
 * Every row uses one scale, so the "today" line and the years line up across policies and their
 * relative order reads without the exact dates (those are in the tooltip).
 */

import dayjs from "dayjs";

import { parseDateInput } from "@/lib/date";
import { paymentUnit, type PolicySummary } from "./schedule";

const DATE_FORMAT = "YYYY-MM-DD";

/** A next premium this many days away or closer shows as due soon. */
export const DUE_SOON_DAYS = 30;

/** Share of the axis for dated time when some cover is lifelong; the rest is where it runs off. */
const DATED_SHARE = 0.9;

/** Where (in percent) dated time ends and lifelong cover starts running off the axis. */
export const OPEN_END_START = DATED_SHARE * 100;

/** Above this many years the axis ticks every decade, otherwise every five years. */
const DECADE_TICKS_FROM_YEARS = 25;

export interface PolicyTimeline {
  start: string;
  /** How far the premiums paid so far reach: the first premium plus that many years or months. */
  paidUntil: string;
  /** Where the whole premium schedule (paid plus still to pay) reaches. */
  paymentEnd: string;
  nextPayment: string | null;
  /** Days from today to the next premium. */
  dueInDays: number | null;
  /** Null for lifelong cover, or an age whose birthday isn't known yet: the line runs off the end. */
  coverageEnd: string | null;
  payout: string | null;
}

/** The policy's key days, or null when it has no valid first premium to anchor them. */
export function policyTimeline(
  summary: PolicySummary,
  today: string,
): PolicyTimeline | null {
  const { policy, progress } = summary;
  if (!parseDateInput(policy.firstPaymentDate)) return null;
  const unit = paymentUnit(policy);
  const after = (count: number) =>
    dayjs(policy.firstPaymentDate).add(count, unit).format(DATE_FORMAT);
  const nextPayment = progress.nextPaymentDate;
  return {
    start: policy.firstPaymentDate,
    paidUntil: after(progress.paidCount),
    paymentEnd: after(progress.totalCount),
    nextPayment,
    dueInDays: nextPayment ? dayjs(nextPayment).diff(today, "day") : null,
    coverageEnd: summary.coverageUntil.date,
    payout: summary.earliestPayout?.date ?? null,
  };
}

export interface TimelineScale {
  /** Epoch ms of January 1 of the earliest year shown. */
  from: number;
  /** Epoch ms of January 1 after the latest year shown. */
  to: number;
  /** Some cover is lifelong, so dated time leaves room at the right for it to run off. */
  openEnded: boolean;
}

function yearStart(year: number): number {
  return dayjs(`${year}-01-01`).valueOf();
}

/** One scale for every row: whole years from the earliest first premium to the latest known day. */
export function timelineScale(
  timelines: PolicyTimeline[],
  today: string,
): TimelineScale {
  const years = [
    today,
    ...timelines.flatMap((timeline) => [
      timeline.start,
      timeline.paymentEnd,
      timeline.coverageEnd,
      timeline.payout,
    ]),
  ]
    .filter((day): day is string => day !== null)
    .map((day) => Number(day.slice(0, 4)));
  return {
    from: yearStart(Math.min(...years)),
    to: yearStart(Math.max(...years) + 1),
    openEnded: timelines.some((timeline) => timeline.coverageEnd === null),
  };
}

/** A day's position along the axis in percent; no day means the open (lifelong) end. */
export function positionOf(scale: TimelineScale, day: string | null): number {
  if (day === null) return 100;
  const share = scale.openEnded ? DATED_SHARE : 1;
  const ratio = (dayjs(day).valueOf() - scale.from) / (scale.to - scale.from);
  return Math.min(100, Math.max(0, ratio * share * 100));
}

/** Round years to label on the axis, strictly inside the shown range. */
export function axisYears(scale: TimelineScale): number[] {
  const first = dayjs(scale.from).year();
  const last = dayjs(scale.to).year();
  const step = last - first > DECADE_TICKS_FROM_YEARS ? 10 : 5;
  const years: number[] = [];
  for (
    let year = Math.ceil((first + 1) / step) * step;
    year < last;
    year += step
  ) {
    years.push(year);
  }
  return years;
}
