import { cn } from "@/lib/utils";

/**
 * One look per mark in the policies table's little charts, shared by the cells and their tooltips'
 * keys, so a tooltip teaches what the marks in its cell mean.
 */
export const MARK = {
  paid: "h-2 rounded-full bg-primary",
  toPay: "h-2 rounded-full bg-primary/30",
  cover: "h-0.5 bg-foreground/35",
  lifelong: "h-0 border-t-2 border-dashed border-foreground/35",
  next: "h-2.5 w-2.5 rounded-full border-2 bg-background",
  nextSoon: "border-amber-500",
  nextLater: "border-foreground",
  payout: "h-2 w-2 rotate-45 bg-emerald-500",
} as const;

/** A line or bar mark at swatch size for a tooltip's key; point marks already have their size. */
export function lineSwatch(mark: string): string {
  return cn(mark, "w-3");
}
