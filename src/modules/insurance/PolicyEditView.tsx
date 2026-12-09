import {
  type FormEvent,
  type ReactNode,
  useId,
  useMemo,
  useState,
} from "react";

import { X } from "lucide-react";

import { CurrencySelect } from "@/components/currency-select";
import { DatePicker } from "@/components/date-picker";
import { ItemFormShell } from "@/components/ItemFormShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useT } from "@/i18n";
import { cn } from "@/lib/utils";
import { useVaultStore } from "@/stores/vault-store";
import { defaultSettings } from "@/vault/model";
import { optionsWithExtras } from "@/vault/taxonomy";
import { EContractInput } from "./EContract";
import { PolicyAttachmentsInput } from "./PolicyAttachments";
import { RowsEditor } from "./parts";
import {
  type CashValueForm,
  type ClaimForm,
  emptyCashValueForm,
  emptyClaimForm,
  emptyPayoutForm,
  emptyPolicyForm,
  formFromPolicy,
  insurancePolicies,
  insuredPeople,
  type PayoutForm,
  type PolicyForm,
  policyFromForm,
  readCompanyOptions,
  readChannelOptions,
  readKindOptions,
  type TimeForm,
  type TimeMode,
  validatePolicyForm,
} from "./logic";
import {
  INSURANCE_MODULE_ID,
  type InsurancePolicy,
  PAYMENT_FREQUENCIES,
  PAYOUT_FREQUENCIES,
  POLICY_STATUSES,
  POLICY_TYPES,
  RENEWAL_MODES,
} from "./types";

const textareaClass =
  "min-h-20 w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function PolicyEditView({
  item,
  onSave,
  onCancel,
}: {
  item?: InsurancePolicy;
  onSave: (item: InsurancePolicy) => void;
  onCancel: () => void;
}) {
  const { t } = useT();
  const settings = useVaultStore((s) => s.model?.settings);
  const { companyOptions, kindOptions, channelOptions } = useMemo(() => {
    const current = settings ?? defaultSettings();
    return {
      companyOptions: readCompanyOptions(current),
      kindOptions: readKindOptions(current),
      channelOptions: readChannelOptions(current),
    };
  }, [settings]);
  const [form, setForm] = useState<PolicyForm>(() =>
    item
      ? formFromPolicy(item)
      : emptyPolicyForm({ companies: companyOptions, kinds: kindOptions }),
  );
  const [error, setError] = useState<string | null>(null);
  const slice = useVaultStore((s) => s.model?.modules[INSURANCE_MODULE_ID]);
  const people = useMemo(
    () => insuredPeople(insurancePolicies(Array.isArray(slice) ? slice : [])),
    [slice],
  );
  const listId = useId();
  const renewing = form.renewal !== "none";

  function update<K extends keyof PolicyForm>(key: K, value: PolicyForm[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const problem = validatePolicyForm(form);
    if (problem) {
      setError(problem);
      return;
    }
    onSave(policyFromForm(form, item, new Date().toISOString()));
  }

  const field = (label: string, control: ReactNode, wide = false) => (
    <label
      className={cn("space-y-1 text-sm font-medium", wide && "col-span-2")}
    >
      {label}
      {control}
    </label>
  );
  const textInput = (key: keyof PolicyForm, label: string, list?: string) => (
    <Input
      aria-label={label}
      list={list}
      onChange={(event) => update(key, event.target.value as never)}
      value={form[key] as string}
    />
  );
  // A value outside the list (imported, or set before the list changed) stays selectable.
  // An optional field also offers a blank first choice.
  const optionSelect = (
    key: "company" | "kind" | "channel",
    label: string,
    options: readonly string[],
    optional = false,
  ) => (
    <Select
      aria-label={label}
      onChange={(event) => update(key, event.target.value)}
      value={form[key]}
    >
      {optional ? <option value="">{t("insurance.unset")}</option> : null}
      {optionsWithExtras(options, form[key]).map((name) => (
        <option key={name} value={name}>
          {name}
        </option>
      ))}
    </Select>
  );
  const numberInput = (key: keyof PolicyForm, label: string) => (
    <Input
      aria-label={label}
      inputMode="decimal"
      onChange={(event) => update(key, event.target.value as never)}
      value={form[key] as string}
    />
  );

  return (
    <ItemFormShell
      cancelLabel={t("common.cancel")}
      description={t("insurance.formHint")}
      error={error}
      mode={item ? "edit" : "create"}
      onCancel={onCancel}
      onSubmit={submit}
      title={t(item ? "insurance.edit" : "insurance.new")}
    >
      <datalist id={`${listId}-people`}>
        {people.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>

      <SectionTitle>{t("insurance.section.basics")}</SectionTitle>
      {field(
        t("insurance.field.name"),
        textInput("name", t("insurance.field.name")),
      )}
      {field(
        t("insurance.field.policyNumber"),
        textInput("policyNumber", t("insurance.field.policyNumber")),
      )}
      {field(
        t("insurance.field.company"),
        optionSelect("company", t("insurance.field.company"), companyOptions),
      )}
      {field(
        t("insurance.field.channel"),
        optionSelect(
          "channel",
          t("insurance.field.channel"),
          channelOptions,
          true,
        ),
      )}
      {field(
        t("insurance.field.type"),
        <Select
          aria-label={t("insurance.field.type")}
          onChange={(event) =>
            update("type", event.target.value as PolicyForm["type"])
          }
          value={form.type}
        >
          {POLICY_TYPES.map((type) => (
            <option key={type} value={type}>
              {t(`insurance.type.${type}`)}
            </option>
          ))}
        </Select>,
      )}
      {field(
        t("field.status"),
        <Select
          aria-label={t("field.status")}
          onChange={(event) =>
            update("status", event.target.value as PolicyForm["status"])
          }
          value={form.status}
        >
          {POLICY_STATUSES.map((status) => (
            <option key={status} value={status}>
              {t(`insurance.status.${status}`)}
            </option>
          ))}
        </Select>,
      )}
      {field(
        t("insurance.field.kind"),
        optionSelect("kind", t("insurance.field.kind"), kindOptions),
      )}
      {field(
        t("insurance.field.policyholder"),
        textInput(
          "policyholder",
          t("insurance.field.policyholder"),
          `${listId}-people`,
        ),
      )}
      {field(
        t("insurance.field.insured"),
        textInput("insured", t("insurance.field.insured"), `${listId}-people`),
      )}
      {field(
        t("insurance.field.beneficiary"),
        textInput(
          "beneficiary",
          t("insurance.field.beneficiary"),
          `${listId}-people`,
        ),
      )}
      {field(
        t("insurance.field.sumInsured"),
        textInput("sumInsured", t("insurance.field.sumInsured")),
      )}
      {/* A div, not a label: the mode select and the file / link control each name themselves. */}
      <div className="col-span-2 space-y-1 text-sm font-medium">
        {t("insurance.eContract")}
        <EContractInput
          onChange={(value) => update("eContract", value)}
          value={form.eContract}
        />
      </div>

      <SectionTitle>{t("insurance.section.payment")}</SectionTitle>
      {field(
        t("insurance.field.premium"),
        numberInput("premium", t("insurance.field.premium")),
      )}
      {field(
        t("field.currency"),
        <CurrencySelect
          aria-label={t("field.currency")}
          onChange={(event) => update("currency", event.target.value)}
          value={form.currency}
        />,
      )}
      {field(
        t("insurance.field.frequency"),
        <Select
          aria-label={t("insurance.field.frequency")}
          onChange={(event) =>
            update(
              "paymentFrequency",
              event.target.value as PolicyForm["paymentFrequency"],
            )
          }
          value={form.paymentFrequency}
        >
          {PAYMENT_FREQUENCIES.filter(
            (frequency) => !renewing || frequency !== "single",
          ).map((frequency) => (
            <option key={frequency} value={frequency}>
              {t(`insurance.frequency.${frequency}`)}
            </option>
          ))}
        </Select>,
      )}
      {field(
        t("insurance.field.renewal"),
        <Select
          aria-label={t("insurance.field.renewal")}
          onChange={(event) => {
            const renewal = event.target.value as PolicyForm["renewal"];
            setForm((current) => ({
              ...current,
              renewal,
              paymentFrequency:
                renewal !== "none" && current.paymentFrequency === "single"
                  ? "yearly"
                  : current.paymentFrequency,
            }));
          }}
          value={form.renewal}
        >
          {RENEWAL_MODES.map((mode) => (
            <option key={mode} value={mode}>
              {t(`insurance.renewal.${mode}`)}
            </option>
          ))}
        </Select>,
      )}
      {renewing
        ? null
        : field(
            t("insurance.field.paymentYears"),
            <Input
              aria-label={t("insurance.field.paymentYears")}
              disabled={form.paymentFrequency === "single"}
              inputMode="numeric"
              onChange={(event) => update("paymentYears", event.target.value)}
              value={
                form.paymentFrequency === "single" ? "1" : form.paymentYears
              }
            />,
          )}
      {field(
        t("insurance.field.firstPaymentDate"),
        <DatePicker
          aria-label={t("insurance.field.firstPaymentDate")}
          onChange={(value) => update("firstPaymentDate", value)}
          value={form.firstPaymentDate}
        />,
      )}
      {field(
        t("insurance.field.paymentsStoppedOn"),
        <DatePicker
          aria-label={t("insurance.field.paymentsStoppedOn")}
          clearable
          onChange={(value) => update("paymentsStoppedOn", value)}
          placeholder={t("insurance.notStopped")}
          value={form.paymentsStoppedOn}
        />,
      )}
      {field(
        t("insurance.field.paymentAccount"),
        textInput("paymentAccount", t("insurance.field.paymentAccount")),
        true,
      )}

      <SectionTitle>{t("insurance.section.coverage")}</SectionTitle>
      {/* A div, not a label: the time input holds two controls, each with its own name. */}
      {renewing ? null : (
        <div className="space-y-1 text-sm font-medium">
          {t("insurance.field.coverageUntil")}
          <TimeInput
            allowNone
            label={t("insurance.field.coverageUntil")}
            onChange={(value) => update("coverageUntil", value)}
            value={form.coverageUntil}
          />
        </div>
      )}
      {field(
        t("insurance.field.guaranteedRate"),
        numberInput("guaranteedRate", t("insurance.field.guaranteedRate")),
      )}
      {field(
        t("insurance.field.expectedRate"),
        numberInput("expectedRate", t("insurance.field.expectedRate")),
      )}
      {field(
        t("insurance.field.surrenderValue"),
        numberInput("surrenderValue", t("insurance.field.surrenderValue")),
      )}
      {field(
        t("insurance.field.surrenderValueDate"),
        <DatePicker
          aria-label={t("insurance.field.surrenderValueDate")}
          clearable
          onChange={(value) => update("surrenderValueDate", value)}
          value={form.surrenderValueDate}
        />,
      )}
      {field(
        t("insurance.field.coverage"),
        <textarea
          aria-label={t("insurance.field.coverage")}
          className={textareaClass}
          onChange={(event) => update("coverage", event.target.value)}
          value={form.coverage}
        />,
        true,
      )}

      <RowsEditor
        addLabel={t("insurance.addPayout")}
        hint={t("insurance.payoutHint")}
        onAdd={() => update("payouts", [...form.payouts, emptyPayoutForm()])}
        title={t("insurance.field.payouts")}
      >
        {form.payouts.map((plan, index) => (
          <PayoutRow
            index={index}
            key={plan.id}
            onChange={(next) =>
              update(
                "payouts",
                form.payouts.map((row) => (row.id === plan.id ? next : row)),
              )
            }
            onRemove={() =>
              update(
                "payouts",
                form.payouts.filter((row) => row.id !== plan.id),
              )
            }
            value={plan}
          />
        ))}
      </RowsEditor>

      <RowsEditor
        addLabel={t("insurance.addCashValue")}
        onAdd={() =>
          update("cashValues", [...form.cashValues, emptyCashValueForm()])
        }
        title={t("insurance.field.cashValues")}
      >
        {form.cashValues.map((point, index) => (
          <CashValueRow
            index={index}
            key={point.id}
            onChange={(next) =>
              update(
                "cashValues",
                form.cashValues.map((row) =>
                  row.id === point.id ? next : row,
                ),
              )
            }
            onRemove={() =>
              update(
                "cashValues",
                form.cashValues.filter((row) => row.id !== point.id),
              )
            }
            value={point}
          />
        ))}
      </RowsEditor>

      <RowsEditor
        addLabel={t("insurance.addClaim")}
        onAdd={() => update("claims", [...form.claims, emptyClaimForm()])}
        title={t("insurance.field.claims")}
      >
        {form.claims.map((claim, index) => (
          <ClaimRow
            index={index}
            key={claim.id}
            onChange={(next) =>
              update(
                "claims",
                form.claims.map((row) => (row.id === claim.id ? next : row)),
              )
            }
            onRemove={() =>
              update(
                "claims",
                form.claims.filter((row) => row.id !== claim.id),
              )
            }
            value={claim}
          />
        ))}
      </RowsEditor>

      <PolicyAttachmentsInput
        onChange={(value) => update("attachments", value)}
        value={form.attachments}
      />

      {field(
        t("field.notes"),
        <textarea
          aria-label={t("field.notes")}
          className={textareaClass}
          onChange={(event) => update("notes", event.target.value)}
          value={form.notes}
        />,
        true,
      )}
    </ItemFormShell>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <h2 className="col-span-2 border-b border-border pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h2>
  );
}

/** A date, the insured's age, or (for cover) nothing, meaning for life. */
function TimeInput({
  label,
  value,
  onChange,
  allowNone = false,
}: {
  label: string;
  value: TimeForm;
  onChange: (value: TimeForm) => void;
  allowNone?: boolean;
}) {
  const { t } = useT();
  const modes: TimeMode[] = allowNone
    ? ["none", "date", "age"]
    : ["date", "age"];
  return (
    <div className="flex gap-2">
      <Select
        aria-label={t("insurance.timeModeFor", { field: label })}
        className="w-28 shrink-0"
        onChange={(event) =>
          onChange({ ...value, mode: event.target.value as TimeMode })
        }
        value={value.mode}
      >
        {modes.map((mode) => (
          <option key={mode} value={mode}>
            {t(`insurance.timeMode.${mode}`)}
          </option>
        ))}
      </Select>
      {value.mode === "date" ? (
        <DatePicker
          aria-label={label}
          className="min-w-0 flex-1"
          onChange={(date) => onChange({ ...value, date })}
          value={value.date}
        />
      ) : value.mode === "age" ? (
        <Input
          aria-label={label}
          inputMode="numeric"
          onChange={(event) => onChange({ ...value, age: event.target.value })}
          placeholder={t("insurance.agePlaceholder")}
          value={value.age}
        />
      ) : null}
    </div>
  );
}

function RowShell({
  children,
  onRemove,
  removeLabel,
}: {
  children: ReactNode;
  onRemove: () => void;
  removeLabel: string;
}) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-border p-2">
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
        {children}
      </div>
      <Button
        aria-label={removeLabel}
        onClick={onRemove}
        size="icon"
        type="button"
        variant="ghost"
      >
        <X className="h-4 w-4" />
      </Button>
    </div>
  );
}

function PayoutRow({
  value,
  index,
  onChange,
  onRemove,
}: {
  value: PayoutForm;
  index: number;
  onChange: (value: PayoutForm) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const n = index + 1;
  return (
    <RowShell
      onRemove={onRemove}
      removeLabel={t("insurance.removePayout", { n })}
    >
      <div className="w-64">
        <TimeInput
          label={t("insurance.payoutStart", { n })}
          onChange={(start) => onChange({ ...value, start })}
          value={value.start}
        />
      </div>
      <Select
        aria-label={t("insurance.payoutFrequency", { n })}
        className="w-28"
        onChange={(event) =>
          onChange({
            ...value,
            frequency: event.target.value as PayoutForm["frequency"],
          })
        }
        value={value.frequency}
      >
        {PAYOUT_FREQUENCIES.map((frequency) => (
          <option key={frequency} value={frequency}>
            {t(`insurance.payoutFrequency.${frequency}`)}
          </option>
        ))}
      </Select>
      <Input
        aria-label={t("insurance.payoutAmount", { n })}
        className="w-28"
        inputMode="decimal"
        onChange={(event) => onChange({ ...value, amount: event.target.value })}
        placeholder={t("field.amount")}
        value={value.amount}
      />
      {value.frequency === "once" ? null : (
        <Input
          aria-label={t("insurance.payoutTimes", { n })}
          className="w-24"
          inputMode="numeric"
          onChange={(event) =>
            onChange({ ...value, times: event.target.value })
          }
          placeholder={t("insurance.timesPlaceholder")}
          value={value.times}
        />
      )}
      <Input
        aria-label={t("insurance.payoutNote", { n })}
        className="w-full"
        onChange={(event) => onChange({ ...value, note: event.target.value })}
        placeholder={t("field.notes")}
        value={value.note}
      />
    </RowShell>
  );
}

function CashValueRow({
  value,
  index,
  onChange,
  onRemove,
}: {
  value: CashValueForm;
  index: number;
  onChange: (value: CashValueForm) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const n = index + 1;
  return (
    <RowShell
      onRemove={onRemove}
      removeLabel={t("insurance.removeCashValue", { n })}
    >
      <div className="w-64">
        <TimeInput
          label={t("insurance.cashValueAt", { n })}
          onChange={(at) => onChange({ ...value, at })}
          value={value.at}
        />
      </div>
      <Input
        aria-label={t("insurance.cashValueAmount", { n })}
        className="w-32"
        inputMode="decimal"
        onChange={(event) => onChange({ ...value, amount: event.target.value })}
        placeholder={t("field.amount")}
        value={value.amount}
      />
      <Input
        aria-label={t("insurance.cashValueNote", { n })}
        className="w-full"
        onChange={(event) => onChange({ ...value, note: event.target.value })}
        placeholder={t("field.notes")}
        value={value.note}
      />
    </RowShell>
  );
}

function ClaimRow({
  value,
  index,
  onChange,
  onRemove,
}: {
  value: ClaimForm;
  index: number;
  onChange: (value: ClaimForm) => void;
  onRemove: () => void;
}) {
  const { t } = useT();
  const n = index + 1;
  return (
    <RowShell
      onRemove={onRemove}
      removeLabel={t("insurance.removeClaim", { n })}
    >
      <DatePicker
        aria-label={t("insurance.claimDate", { n })}
        className="w-44"
        onChange={(date) => onChange({ ...value, date })}
        value={value.date}
      />
      <Input
        aria-label={t("insurance.claimAmount", { n })}
        className="w-32"
        inputMode="decimal"
        onChange={(event) => onChange({ ...value, amount: event.target.value })}
        placeholder={t("field.amount")}
        value={value.amount}
      />
      <Input
        aria-label={t("insurance.claimDescription", { n })}
        className="w-full"
        onChange={(event) =>
          onChange({ ...value, description: event.target.value })
        }
        placeholder={t("field.description")}
        value={value.description}
      />
    </RowShell>
  );
}
