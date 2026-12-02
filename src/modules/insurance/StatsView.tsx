import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { categoryColorClass } from "@/lib/category-color";
import { formatMoney } from "./logic";
import { SectionCard } from "./parts";
import type { InsuranceStats, NamedTotal, PolicySummary } from "./schedule";
import type { InsurancePolicy } from "./types";

/** Paid bars are the accent; still-to-pay bars are a light tint of the same hue. */
const PAID_BAR = "bg-primary";
const PLANNED_BAR = "bg-primary/30";

export function StatsView({
  stats,
  summaries,
  onView,
}: {
  stats: InsuranceStats;
  summaries: PolicySummary[];
  onView: (policy: InsurancePolicy) => void;
}) {
  const { t, tp } = useT();
  const money = (amount: number) => formatMoney(amount, stats.currency);
  const inForce = summaries.filter((summary) => !summary.inactive).length;
  const tiles = [
    { label: t("insurance.stats.paid"), value: money(stats.paidTotal) },
    {
      label: t("insurance.stats.remaining"),
      value: money(stats.remainingTotal),
    },
    { label: t("insurance.stats.nextYear"), value: money(stats.nextYearTotal) },
    {
      label: t("insurance.stats.policies"),
      value: t("insurance.stats.policiesValue", {
        inForce,
        total: summaries.length,
      }),
    },
  ];
  const byPolicy = [...summaries].sort(
    (a, b) => b.progress.paidAmount - a.progress.paidAmount,
  );

  return (
    <div className="min-h-0 flex-1 space-y-4 overflow-auto p-4">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {tiles.map((tile) => (
          <div
            className="rounded-lg border border-border bg-card px-4 py-3 shadow-sm"
            key={tile.label}
          >
            <p className="text-xs text-muted-foreground">{tile.label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">
              {tile.value}
            </p>
          </div>
        ))}
      </div>
      {stats.missingCurrencies.length > 0 ? (
        <p className="text-xs text-muted-foreground" role="note">
          {t("insurance.stats.missingFx", {
            currencies: stats.missingCurrencies.join(", "),
          })}
        </p>
      ) : null}

      <SectionCard
        aside={
          <div className="flex items-center gap-3 text-xs text-muted-foreground">
            <Legend
              className={PAID_BAR}
              label={t("insurance.stats.legendPaid")}
            />
            <Legend
              className={PLANNED_BAR}
              label={t("insurance.stats.legendPlanned")}
            />
          </div>
        }
        title={t("insurance.stats.byYear")}
      >
        <YearBars money={money} stats={stats} />
      </SectionCard>

      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title={t("insurance.stats.byCompany")}>
          <TotalsList colored money={money} totals={stats.byCompany} />
        </SectionCard>
        <SectionCard title={t("insurance.stats.byInsured")}>
          <TotalsList money={money} totals={stats.byInsured} />
        </SectionCard>
      </div>

      <SectionCard title={t("insurance.stats.byPolicy")}>
        <ul className="divide-y divide-border">
          {byPolicy.map(({ policy, progress, inactive }) => (
            <li
              className={cn(
                "flex items-center gap-3 px-4 py-2 text-sm",
                inactive && "text-muted-foreground opacity-60",
              )}
              key={policy.id}
            >
              <button
                className="min-w-0 flex-1 truncate text-left hover:underline"
                onClick={() => onView(policy)}
                type="button"
              >
                {policy.name}
                <span className="ml-2 text-xs text-muted-foreground">
                  {policy.insured}
                </span>
              </button>
              <span className="w-24 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {tp("insurance.stats.payments", progress.paidCount)}
              </span>
              <span className="w-28 shrink-0 text-right font-medium tabular-nums">
                {formatMoney(progress.paidAmount, policy.currency)}
              </span>
              <span className="w-32 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
                {progress.remainingAmount > 0
                  ? t("insurance.stats.toGo", {
                      amount: formatMoney(
                        progress.remainingAmount,
                        policy.currency,
                      ),
                    })
                  : ""}
              </span>
            </li>
          ))}
        </ul>
      </SectionCard>
    </div>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span
        aria-hidden="true"
        className={cn("h-2.5 w-2.5 rounded-sm", className)}
      />
      {label}
    </span>
  );
}

function YearBars({
  stats,
  money,
}: {
  stats: InsuranceStats;
  money: (amount: number) => string;
}) {
  const { t } = useT();
  const max = Math.max(
    0,
    ...stats.byYear.map((year) => year.paid + year.planned),
  );
  if (stats.byYear.length === 0 || max === 0) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">-</p>;
  }
  const width = (amount: number) => `${(amount / max) * 100}%`;
  return (
    <ul className="space-y-1 px-4 py-3">
      {stats.byYear.map((year) => {
        const total = year.paid + year.planned;
        const tooltip = t("insurance.stats.yearTooltip", {
          year: year.year,
          paid: money(year.paid),
          planned: money(year.planned),
        });
        return (
          <li
            className="flex items-center gap-3 text-xs"
            key={year.year}
            title={tooltip}
          >
            <span className="w-10 shrink-0 tabular-nums text-muted-foreground">
              {year.year}
            </span>
            <div
              className="flex h-4 min-w-0 flex-1 gap-0.5"
              aria-label={tooltip}
              role="img"
            >
              {year.paid > 0 ? (
                <span
                  className={cn("h-full rounded-r", PAID_BAR)}
                  style={{ width: width(year.paid) }}
                />
              ) : null}
              {year.planned > 0 ? (
                <span
                  className={cn("h-full rounded-r", PLANNED_BAR)}
                  style={{ width: width(year.planned) }}
                />
              ) : null}
            </div>
            <span className="w-24 shrink-0 text-right tabular-nums">
              {money(total)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function TotalsList({
  totals,
  money,
  colored = false,
}: {
  totals: NamedTotal[];
  money: (amount: number) => string;
  colored?: boolean;
}) {
  const max = Math.max(0, ...totals.map((total) => total.amount));
  return (
    <ul className="space-y-2 px-4 py-3">
      {totals.map((total) => (
        <li className="text-sm" key={total.name}>
          <div className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{total.name}</span>
            <span className="tabular-nums">{money(total.amount)}</span>
          </div>
          <div className="mt-1 h-1.5 rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full",
                colored ? categoryColorClass(total.name) : PAID_BAR,
              )}
              style={{ width: max > 0 ? `${(total.amount / max) * 100}%` : 0 }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}
