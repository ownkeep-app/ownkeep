import { useEffect, useMemo, useState } from "react";

import { DatePicker } from "@/components/date-picker";
import { useT } from "@/i18n";
import { useVaultStore } from "@/stores/vault-store";
import type { VaultSettings } from "@/vault/model";
import { parseOptionLines } from "@/vault/taxonomy";
import {
  insurancePolicies,
  insuredPeople,
  readBirthDates,
  readChannelOptions,
  readCompanyOptions,
  readKindOptions,
} from "./logic";
import { INSURANCE_MODULE_ID } from "./types";

/**
 * Birth dates of everyone insured. Payouts and cover given as an age ("from 60") only get a date
 * once the person's birthday is known; one entry serves all of their policies.
 */
export function BirthDatesEditor() {
  const { t } = useT();
  const model = useVaultStore((s) => s.model);
  const updateSettings = useVaultStore((s) => s.updateInsuranceSettings);
  const birthDates = useMemo(
    () => (model ? readBirthDates(model.settings) : {}),
    [model],
  );
  const people = useMemo(() => {
    const slice = model?.modules[INSURANCE_MODULE_ID];
    const named = insuredPeople(
      insurancePolicies(Array.isArray(slice) ? slice : []),
    );
    return [...new Set([...named, ...Object.keys(birthDates)])];
  }, [model, birthDates]);

  if (people.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        {t("insurance.birthDates.none")}
      </p>
    );
  }

  function change(name: string, date: string) {
    const next = { ...birthDates };
    if (date) next[name] = date;
    else delete next[name];
    void updateSettings({ birthDates: next });
  }

  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {t("insurance.birthDates.hint")}
      </p>
      {people.map((name) => (
        <label className="flex items-center gap-3 text-sm" key={name}>
          <span className="w-24 shrink-0 truncate font-medium">{name}</span>
          <DatePicker
            aria-label={t("insurance.birthDates.for", { name })}
            className="flex-1"
            clearable
            onChange={(date) => change(name, date)}
            placeholder={t("insurance.birthDates.unset")}
            value={birthDates[name] ?? ""}
          />
        </label>
      ))}
    </div>
  );
}

type OptionListKey = "companyOptions" | "kindOptions" | "channelOptions";

/** One option list (insurers, kinds or purchase channels), one entry per line, saved when the field loses focus. */
function OptionListEditor({
  settingKey,
  read,
  label,
  hint,
  emptyMessage,
}: {
  settingKey: OptionListKey;
  read: (settings: VaultSettings) => string[];
  label: string;
  hint: string;
  emptyMessage: string;
}) {
  const settings = useVaultStore((s) => s.model?.settings);
  const updateSettings = useVaultStore((s) => s.updateInsuranceSettings);
  const stored = useMemo(
    () => (settings ? read(settings) : []),
    [settings, read],
  );
  const [text, setText] = useState(stored.join("\n"));
  const [empty, setEmpty] = useState(false);

  useEffect(() => setText(stored.join("\n")), [stored]);

  async function persist() {
    const options = parseOptionLines(text);
    setEmpty(options.length === 0);
    if (options.length === 0) return;
    setText(options.join("\n"));
    if (options.join("\n") !== stored.join("\n")) {
      await updateSettings({ [settingKey]: options });
    }
  }

  return (
    <label className="grid gap-1 text-sm">
      <span className="font-medium">{label}</span>
      <span className="text-xs text-muted-foreground">{hint}</span>
      <textarea
        aria-invalid={empty}
        aria-label={label}
        className="min-h-24 rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        onBlur={() => void persist()}
        onChange={(event) => setText(event.target.value)}
        value={text}
      />
      {empty ? (
        <span className="text-xs text-destructive" role="alert">
          {emptyMessage}
        </span>
      ) : null}
    </label>
  );
}

/** Settings → Insurance card, also opened from the module header. */
export function InsuranceSettingsPanel() {
  const { t } = useT();
  return (
    <div className="space-y-4 rounded-md border border-border bg-card p-3">
      <OptionListEditor
        emptyMessage={t("insurance.companyOptionsEmpty")}
        hint={t("insurance.companyOptionsHint")}
        label={t("insurance.companyOptions")}
        read={readCompanyOptions}
        settingKey="companyOptions"
      />
      <OptionListEditor
        emptyMessage={t("insurance.kindOptionsEmpty")}
        hint={t("insurance.kindOptionsHint")}
        label={t("insurance.kindOptions")}
        read={readKindOptions}
        settingKey="kindOptions"
      />
      <OptionListEditor
        emptyMessage={t("insurance.channelOptionsEmpty")}
        hint={t("insurance.channelOptionsHint")}
        label={t("insurance.channelOptions")}
        read={readChannelOptions}
        settingKey="channelOptions"
      />
      <div className="space-y-2">
        <p className="text-sm font-medium">{t("insurance.birthDates.title")}</p>
        <BirthDatesEditor />
      </div>
    </div>
  );
}
