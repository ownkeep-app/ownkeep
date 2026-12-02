import { CalendarClock, HandCoins } from "lucide-react";

import { CategoryBadge } from "@/components/CategoryBadge";
import { useT } from "@/i18n";
import { formatDay, formatMoney, formatPayoutAmount } from "./logic";
import { SectionCard } from "./parts";
import type { PayoutOutlook, UpcomingPayment } from "./schedule";
import type { InsurancePolicy } from "./types";

/** The next year at a glance: premiums to pay and money to collect, each in its own card. */
export function ScheduleView({
  payments,
  outlook,
  paymentTotal,
  currency,
  onView,
}: {
  payments: UpcomingPayment[];
  outlook: PayoutOutlook;
  /** Next year's premiums in the base currency. */
  paymentTotal: number;
  currency: string;
  onView: (policy: InsurancePolicy) => void;
}) {
  const { t, tp } = useT();
  return (
    <div className="grid min-h-0 flex-1 content-start gap-4 overflow-auto p-4 lg:grid-cols-2">
      <SectionCard
        aside={
          <span className="text-sm font-semibold tabular-nums">
            {formatMoney(paymentTotal, currency)}
          </span>
        }
        title={t("insurance.schedule.payments")}
      >
        {payments.length === 0 ? (
          <Empty icon={<CalendarClock className="h-4 w-4" />}>
            {t("insurance.schedule.noPayments")}
          </Empty>
        ) : (
          <ul className="divide-y divide-border">
            {payments.map(({ date, policy, amount }) => (
              <li
                className="flex items-center gap-3 px-4 py-2 text-sm"
                key={`${policy.id}-${date}`}
              >
                <span className="w-28 shrink-0 tabular-nums text-muted-foreground">
                  {formatDay(date)}
                </span>
                <PolicyLink onView={onView} policy={policy} />
                <span className="shrink-0 font-medium tabular-nums">
                  {formatMoney(amount, policy.currency)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>

      <SectionCard title={t("insurance.schedule.payouts")}>
        {outlook.upcoming.length === 0 ? (
          <Empty icon={<HandCoins className="h-4 w-4" />}>
            {t("insurance.schedule.noPayouts")}
          </Empty>
        ) : (
          <ul className="divide-y divide-border">
            {outlook.upcoming.map(({ date, policy, plan, kind }) => (
              <li
                className="flex items-start gap-3 px-4 py-2 text-sm"
                key={`${policy.id}-${plan.id}`}
              >
                <span className="w-28 shrink-0 tabular-nums text-muted-foreground">
                  {formatDay(date)}
                </span>
                <div className="min-w-0 flex-1">
                  <p>
                    {t(`insurance.schedule.payout.${kind}`, {
                      date: formatDay(date),
                      policy: policy.name,
                      amount: formatPayoutAmount(plan, policy.currency),
                    })}
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <CategoryBadge category={policy.company} />
                    <span>{policy.insured}</span>
                    {plan.note ? <span>{plan.note}</span> : null}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {outlook.undated.length > 0 ? (
          <p className="border-t border-border px-4 py-2 text-xs text-muted-foreground">
            {tp("insurance.schedule.undated", outlook.undated.length, {
              people: [
                ...new Set(outlook.undated.map(({ policy }) => policy.insured)),
              ].join("、"),
            })}
          </p>
        ) : null}
      </SectionCard>
    </div>
  );
}

function PolicyLink({
  policy,
  onView,
}: {
  policy: InsurancePolicy;
  onView: (policy: InsurancePolicy) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <button
        className="truncate text-left hover:underline"
        onClick={() => onView(policy)}
        type="button"
      >
        {policy.name}
      </button>
      <span className="shrink-0 text-xs text-muted-foreground">
        {policy.insured}
      </span>
      <CategoryBadge category={policy.company} />
    </div>
  );
}

function Empty({
  icon,
  children,
}: {
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <p className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
      {icon}
      {children}
    </p>
  );
}
