import type { ReactNode } from "react";

import { Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  categoryColorClass,
  outlineColorClass,
  personColorClass,
} from "@/lib/category-color";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import type { PolicyStatus } from "./types";

const STATUS_CLASS: Record<PolicyStatus, string> = {
  active:
    "bg-emerald-500/15 text-emerald-800 dark:bg-emerald-400/20 dark:text-emerald-200",
  paidUp: "bg-sky-500/15 text-sky-800 dark:bg-sky-400/20 dark:text-sky-200",
  claimed: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
  surrendered: "bg-muted text-muted-foreground",
};

/**
 * Every badge in a policy row is 20px tall and vertically centred. Centring matters because a
 * truncating `inline-block` takes its bottom edge as its baseline, so badges left on the baseline
 * would sit at different heights depending on whether they truncate.
 */
export const ROW_BADGE_ALIGN = "align-middle";

/** A policy's kind (保险类型) as an outlined pill, one colour per kind. */
export function PolicyKindBadge({ kind }: { kind: string }) {
  const name = kind.trim();
  if (!name) return <span className="text-muted-foreground">-</span>;
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate whitespace-nowrap rounded-sm border px-1.5 py-px text-xs font-medium",
        ROW_BADGE_ALIGN,
        outlineColorClass(name),
      )}
      title={name}
    >
      {name}
    </span>
  );
}

export function PolicyStatusBadge({ status }: { status: PolicyStatus }) {
  const { t } = useT();
  return (
    <span
      className={cn(
        "inline-block whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium",
        ROW_BADGE_ALIGN,
        STATUS_CLASS[status],
      )}
    >
      {t(`insurance.status.${status}`)}
    </span>
  );
}

/** A person's name as a tinted badge, one colour per person, styled like the status badge. */
export function PersonBadge({ name }: { name: string }) {
  const trimmed = name.trim();
  if (!trimmed) return <span className="text-muted-foreground">-</span>;
  return (
    <span
      className={cn(
        "inline-block max-w-full truncate whitespace-nowrap rounded-sm px-2 py-0.5 text-xs font-medium",
        ROW_BADGE_ALIGN,
        personColorClass(trimmed),
      )}
      title={trimmed}
    >
      {trimmed}
    </span>
  );
}

/** A company's colour as a thin bar, so rows of one insurer line up visually at a glance. */
export function CompanyMarker({ company }: { company: string }) {
  const name = company.trim();
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block h-8 w-1 shrink-0 rounded-full",
        name ? categoryColorClass(name) : "bg-border",
      )}
    />
  );
}

/** A card section heading used by the schedule and statistics views. */
export function SectionCard({
  title,
  aside,
  children,
  className,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      aria-label={title}
      className={cn(
        "flex min-w-0 flex-col rounded-lg border border-border bg-card shadow-sm",
        className,
      )}
    >
      <header className="flex items-center gap-2 border-b border-border px-4 py-3">
        <h2 className="min-w-0 flex-1 text-sm font-semibold">{title}</h2>
        {aside}
      </header>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

/** A form section of rows (payouts, claims, attachments…) with its add button in the heading. */
export function RowsEditor({
  title,
  hint,
  addLabel,
  onAdd,
  children,
}: {
  title: string;
  hint?: string;
  addLabel: string;
  onAdd: () => void;
  children: ReactNode;
}) {
  return (
    <div className="col-span-2 space-y-2">
      <div className="flex items-center gap-2 border-b border-border pb-1 pt-2">
        <h2 className="flex-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {title}
        </h2>
        <Button onClick={onAdd} size="sm" type="button" variant="outline">
          <Plus className="h-4 w-4" />
          {addLabel}
        </Button>
      </div>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
      {children}
    </div>
  );
}
