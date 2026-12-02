import { useT } from "@/i18n";
import { DetailTooltip, type TooltipDetail } from "./DetailTooltip";
import { formatMoney } from "./logic";
import { lineSwatch, MARK } from "./marks";
import { paidPercent, type PolicySummary } from "./schedule";

/**
 * The premium per payment (its frequency is in the tooltip), with a 3px progress bar laid over the cell's bottom border: the faint
 * track is the whole schedule and spans the full cell width, the solid part is the share already
 * paid. The table cell must be `relative` for it; the exact amounts are in the tooltip.
 */
export function PremiumCell({ summary }: { summary: PolicySummary }) {
  const { t } = useT();
  const { policy, progress } = summary;
  const money = (amount: number) => formatMoney(amount, policy.currency);
  const total = progress.paidAmount + progress.remainingAmount;
  // "¥28,080 (9 × ¥3,120)", or just "¥0" when there's nothing to count.
  const times = (count: number) =>
    count === 0
      ? money(0)
      : `${money(count * policy.premium)} (${count} × ${money(policy.premium)})`;

  const details: TooltipDetail[] = [
    {
      mark: "",
      label: t(`insurance.premium.per.${policy.paymentFrequency}`),
      value: money(policy.premium),
    },
    {
      mark: lineSwatch(MARK.paid),
      label: t("insurance.paidTotal"),
      value: times(progress.paidCount),
    },
    {
      mark: lineSwatch(MARK.toPay),
      label: t("insurance.remainingTotal"),
      value: times(progress.upcomingDates.length),
    },
    { mark: "", label: t("insurance.premium.total"), value: money(total) },
  ];

  return (
    <DetailTooltip
      details={details}
      testId="policy-premium"
      title={policy.name}
    >
      {/* How often it's paid is in the tooltip, which keeps this column narrow. */}
      <p className="truncate tabular-nums">{money(policy.premium)}</p>
      {/* One pixel down, so the track covers the border line across the whole cell. */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 -bottom-px h-[3px] bg-primary/30"
      >
        <span
          className="absolute inset-y-0 left-0 bg-primary"
          style={{ width: `${paidPercent(progress)}%` }}
        />
      </div>
    </DetailTooltip>
  );
}
