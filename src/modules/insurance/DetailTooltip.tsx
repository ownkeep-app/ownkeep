import type { ReactNode } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";

export interface TooltipDetail {
  /** Classes of the mark this value is drawn with in the cell (see `marks.ts`). */
  mark: string;
  label: string;
  value: string;
}

/**
 * A focusable table-cell chart whose exact values show in a tooltip on hover or focus, each beside
 * the mark that draws it. Screen readers get the same values as the chart's name.
 */
export function DetailTooltip({
  title,
  details,
  testId,
  children,
}: {
  title: string;
  details: TooltipDetail[];
  testId: string;
  children: ReactNode;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <div
          aria-label={details
            .map(({ label, value }) => `${label}: ${value}`)
            .join("; ")}
          className="rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
          data-testid={testId}
          role="img"
          tabIndex={0}
        >
          {children}
        </div>
      </TooltipTrigger>
      <TooltipContent align="start" className="min-w-60">
        <p className="mb-1.5 font-medium">{title}</p>
        <div className="grid grid-cols-[auto_auto_1fr] items-center gap-x-2 gap-y-1">
          {details.map(({ mark, label, value }) => (
            <div className="contents" key={label}>
              <span className="flex h-3 w-3 items-center justify-center">
                <span className={mark} />
              </span>
              <span className="text-muted-foreground">{label}</span>
              <span className="text-right tabular-nums">{value}</span>
            </div>
          ))}
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
