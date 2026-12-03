import { useMemo } from "react";

import { ShieldCheck } from "lucide-react";

import { CategoryBadge } from "@/components/CategoryBadge";
import {
  DetailField,
  DetailFields,
  DetailFieldSpan,
  DetailModalBody,
  DetailModalHero,
} from "@/components/detail-fields";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { useVaultStore } from "@/stores/vault-store";
import {
  formatDay,
  formatMoney,
  formatPayoutAmount,
  formatPolicyTime,
  readBirthDates,
} from "./logic";
import { EContractField } from "./EContract";
import { PolicyAttachmentsField } from "./PolicyAttachments";
import { PolicyStatusBadge } from "./parts";
import {
  birthDateOf,
  resolveTimeForDisplay,
  summarizePolicy,
  todayKey,
} from "./schedule";
import type { BirthDates, InsurancePolicy } from "./types";

const EMPTY_BIRTH_DATES: BirthDates = {};

export function PolicyDetailView({ item }: { item: InsurancePolicy }) {
  const { t, tp } = useT();
  const settings = useVaultStore((s) => s.model?.settings);
  const birthDates = useMemo(
    () => (settings ? readBirthDates(settings) : EMPTY_BIRTH_DATES),
    [settings],
  );
  const summary = summarizePolicy(item, todayKey(), birthDates);
  const { progress } = summary;
  const birthDate = birthDateOf(item, birthDates);
  const time = (value: InsurancePolicy["coverageUntil"]) =>
    formatPolicyTime(resolveTimeForDisplay(value, birthDate));
  const money = (amount: number | null) =>
    amount === null ? "-" : formatMoney(amount, item.currency);
  const rate = (value: number | null) => (value === null ? "-" : `${value}%`);
  const frequency =
    item.paymentFrequency === "single"
      ? t("insurance.frequency.single")
      : t("insurance.paymentPlan", {
          frequency: t(`insurance.frequency.${item.paymentFrequency}`),
          years: item.paymentYears,
        });

  return (
    <DetailModalBody>
      <DetailModalHero>
        <div className="flex flex-wrap items-center gap-2">
          <CategoryBadge category={item.company} />
          <PolicyStatusBadge status={summary.status} />
          <span className="text-xs text-muted-foreground">
            {t(`insurance.type.${item.type}`)}
            {item.kind ? ` · ${item.kind}` : ""}
          </span>
        </div>
        <div className="mt-2 flex items-start gap-2">
          <ShieldCheck className="mt-1 h-4 w-4 text-primary" />
          <h2 className="min-w-0 flex-1 text-lg font-semibold">{item.name}</h2>
        </div>
        {item.policyNumber ? (
          <p className="mt-1 text-sm text-muted-foreground">
            {t("insurance.field.policyNumber")}: {item.policyNumber}
          </p>
        ) : null}
      </DetailModalHero>
      <DetailFields>
        <DetailField
          label={t("insurance.field.policyholder")}
          value={item.policyholder || "-"}
        />
        <DetailField
          label={t("insurance.field.insured")}
          value={item.insured || "-"}
        />
        <DetailField
          label={t("insurance.field.beneficiary")}
          value={item.beneficiary || "-"}
        />
        <DetailField
          label={t("insurance.field.sumInsured")}
          value={item.sumInsured || "-"}
        />
        <DetailField
          label={t("insurance.field.premium")}
          value={money(item.premium)}
        />
        <DetailField
          label={t("insurance.field.paymentPlan")}
          value={frequency}
        />
        <DetailField
          label={t("insurance.field.firstPaymentDate")}
          value={formatDay(item.firstPaymentDate)}
        />
        <DetailField
          label={t("insurance.progress")}
          value={t("insurance.progressDetail", {
            paid: progress.paidCount,
            total: progress.totalCount,
            left: progress.upcomingDates.length,
          })}
        />
        <DetailField
          label={t("insurance.nextPayment")}
          value={
            progress.nextPaymentDate ? formatDay(progress.nextPaymentDate) : "-"
          }
        />
        <DetailField
          label={t("insurance.paidTotal")}
          value={money(progress.paidAmount)}
        />
        <DetailField
          label={t("insurance.remainingTotal")}
          value={money(progress.remainingAmount)}
        />
        <DetailField
          label={t("insurance.field.channel")}
          value={item.channel || "-"}
        />
        <DetailField
          label={t("insurance.field.paymentAccount")}
          value={item.paymentAccount || "-"}
        />
        <DetailField
          label={t("insurance.field.coverageUntil")}
          value={
            item.coverageUntil.date || item.coverageUntil.age !== null
              ? time(item.coverageUntil)
              : t("insurance.lifelong")
          }
        />
        <DetailField
          label={t("insurance.earliestPayout")}
          value={
            summary.earliestPayout
              ? formatPolicyTime(summary.earliestPayout)
              : "-"
          }
        />
        <DetailField
          label={t("insurance.field.guaranteedRate")}
          value={rate(item.guaranteedRate)}
        />
        <DetailField
          label={t("insurance.field.expectedRate")}
          value={rate(item.expectedRate)}
        />
        <DetailField
          label={t("insurance.field.surrenderValue")}
          value={
            item.surrenderValue === null
              ? "-"
              : item.surrenderValueDate
                ? t("insurance.valueAsOf", {
                    amount: money(item.surrenderValue),
                    date: formatDay(item.surrenderValueDate),
                  })
                : money(item.surrenderValue)
          }
        />
        {item.paymentsStoppedOn ? (
          <DetailField
            label={t("insurance.field.paymentsStoppedOn")}
            value={formatDay(item.paymentsStoppedOn)}
          />
        ) : null}
        <EContractField contract={item.eContract} />
        <DetailFieldSpan
          label={t("insurance.field.coverage")}
          value={item.coverage || "-"}
        />

        <DetailList
          empty={
            !birthDate && item.payouts.some((plan) => !plan.start.date)
              ? t("insurance.needsBirthDate", { name: item.insured || "-" })
              : null
          }
          label={t("insurance.field.payouts")}
          rows={item.payouts.map((plan) => ({
            id: plan.id,
            when: time(plan.start),
            what: formatPayoutAmount(plan, item.currency),
            note: plan.note,
          }))}
        />
        <DetailList
          label={t("insurance.field.cashValues")}
          rows={item.cashValues.map((point) => ({
            id: point.id,
            when: time(point.at),
            what: money(point.amount),
            note: point.note,
          }))}
        />
        <DetailList
          label={tp("insurance.claimsCount", item.claims.length)}
          rows={item.claims.map((claim) => ({
            id: claim.id,
            when: formatDay(claim.date),
            what: money(claim.amount),
            note: claim.description,
          }))}
        />
        <PolicyAttachmentsField attachments={item.attachments} />
        <DetailFieldSpan label={t("field.notes")} value={item.notes || "-"} />
      </DetailFields>
    </DetailModalBody>
  );
}

function DetailList({
  label,
  rows,
  empty = null,
}: {
  label: string;
  rows: { id: string; when: string; what: string; note: string }[];
  empty?: string | null;
}) {
  return (
    <div className="col-span-2">
      <p className="text-xs uppercase text-muted-foreground">{label}</p>
      {rows.length === 0 ? (
        <p className="mt-1 text-sm">-</p>
      ) : (
        <ul className="mt-1 divide-y divide-border rounded-md border border-border text-sm">
          {rows.map((row) => (
            <li className="flex gap-3 px-3 py-1.5" key={row.id}>
              <span className="w-44 shrink-0 text-muted-foreground">
                {row.when}
              </span>
              <span className="font-medium">{row.what}</span>
              <span
                className={cn("min-w-0 flex-1 truncate text-muted-foreground")}
              >
                {row.note}
              </span>
            </li>
          ))}
        </ul>
      )}
      {empty ? (
        <p className="mt-1 text-xs text-muted-foreground">{empty}</p>
      ) : null}
    </div>
  );
}
