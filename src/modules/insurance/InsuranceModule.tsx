import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal, flushSync } from "react-dom";

import {
  BarChart3,
  Settings,
  CalendarClock,
  ChevronDown,
  FileDown,
  FileSpreadsheet,
  FileText,
  FileUp,
  List,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";

import { ConfirmDeleteDialog } from "@/components/ConfirmDeleteDialog";
import { DetailModal } from "@/components/DetailModal";
import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useT } from "@/i18n";
import { toastError, toastSuccess } from "@/lib/toast";
import { readFinanceFx } from "@/modules/finance/logic";
import type { ListViewProps } from "@/modules/types";
import { useVaultStore } from "@/stores/vault-store";
import { vaultApi } from "@/vault/api";
import { defaultSettings } from "@/vault/model";
import {
  insuranceCsv,
  insuranceCsvFileName,
  insurancePdfFileName,
} from "./export";
import { InsuranceSettingsPanel } from "./InsuranceSettings";
import {
  type ImportPlan,
  insurancePolicies,
  planInsuranceImport,
  readBirthDates,
} from "./logic";
import { PoliciesTable } from "./PoliciesTable";
import { PolicyDetailView } from "./PolicyDetailView";
import { PolicyEditView } from "./PolicyEditView";
import { PolicyReport } from "./PolicyReport";
import {
  insuranceStats,
  payoutOutlook,
  summarizePolicy,
  todayKey,
  upcomingPayments,
} from "./schedule";
import { ScheduleView } from "./ScheduleView";
import { StatsView } from "./StatsView";
import type { InsurancePolicy } from "./types";

type InsuranceTab = "policies" | "schedule" | "stats";

export function InsuranceListView({
  items,
  focusItemId,
  onFocusItemHandled,
}: ListViewProps<InsurancePolicy>) {
  const { t, tp } = useT();
  const settings = useVaultStore((s) => s.model?.settings) ?? defaultSettings();
  const savePolicy = useVaultStore((s) => s.saveInsurancePolicy);
  const deletePolicy = useVaultStore((s) => s.deleteInsurancePolicy);
  const importInsurance = useVaultStore((s) => s.importInsurance);
  const [tab, setTab] = useState<InsuranceTab>("policies");
  const [viewing, setViewing] = useState<InsurancePolicy | null>(null);
  const [editing, setEditing] = useState<InsurancePolicy | null | undefined>();
  const [pendingDelete, setPendingDelete] = useState<InsurancePolicy | null>(
    null,
  );
  const [showSettings, setShowSettings] = useState(false);
  const [importPlan, setImportPlan] = useState<ImportPlan | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);
  /** The report is mounted (print-only) while Export PDF runs, since the PDF prints the page. */
  const [exportingPdf, setExportingPdf] = useState(false);

  const today = todayKey();
  const birthDates = useMemo(() => readBirthDates(settings), [settings]);
  const fx = useMemo(() => readFinanceFx(settings), [settings]);
  const policies = useMemo(() => insurancePolicies(items), [items]);
  const summaries = useMemo(
    () => policies.map((policy) => summarizePolicy(policy, today, birthDates)),
    [policies, today, birthDates],
  );
  const inForce = summaries.filter((summary) => !summary.inactive).length;

  useEffect(() => {
    if (!focusItemId) return;
    const policy = policies.find((item) => item.id === focusItemId);
    if (!policy) return;
    setViewing(policy);
    onFocusItemHandled?.();
  }, [focusItemId, policies, onFocusItemHandled]);

  async function handleSave(policy: InsurancePolicy) {
    await savePolicy(policy);
    setEditing(undefined);
  }

  async function handleDelete(policy: InsurancePolicy) {
    await deletePolicy(policy.id);
    if (viewing?.id === policy.id) setViewing(null);
    setPendingDelete(null);
  }

  async function previewImport(file: File | undefined) {
    if (!file) return;
    try {
      setImportPlan(
        planInsuranceImport(
          await file.text(),
          policies,
          birthDates,
          new Date().toISOString(),
        ),
      );
    } catch (error) {
      setImportError(
        error instanceof SyntaxError
          ? t("insurance.import.notJson")
          : error instanceof Error
            ? error.message
            : String(error),
      );
    }
  }

  async function exportCsv() {
    try {
      const path = await vaultApi.exportCsv(
        insuranceCsvFileName(today),
        insuranceCsv(policies, today, birthDates),
      );
      if (path) toastSuccess(t("insurance.export.savedTo", { path }));
    } catch (error) {
      toastError(String(error));
    }
  }

  async function exportPdf() {
    // The report must be in the page before the print starts.
    flushSync(() => setExportingPdf(true));
    try {
      const path = await vaultApi.exportPdf(insurancePdfFileName(today));
      if (path) toastSuccess(t("insurance.export.savedTo", { path }));
    } catch (error) {
      toastError(String(error));
    } finally {
      setExportingPdf(false);
    }
  }

  async function confirmImport(plan: ImportPlan) {
    await importInsurance(plan.policies, plan.birthDates);
    setImportPlan(null);
  }

  if (editing !== undefined) {
    return (
      <PolicyEditView
        item={editing ?? undefined}
        onCancel={() => setEditing(undefined)}
        onSave={(policy) => void handleSave(policy)}
      />
    );
  }

  const newButton = (
    <Button onClick={() => setEditing(null)}>
      <Plus className="h-4 w-4" />
      {t("insurance.new")}
    </Button>
  );

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="border-b border-border px-6 py-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-semibold">{t("module.insurance")}</h1>
            <p className="text-sm text-muted-foreground">
              {tp("insurance.count", policies.length, { inForce })}
            </p>
          </div>
          <Button
            onClick={() => setShowSettings(true)}
            type="button"
            variant="outline"
          >
            <Settings className="h-4 w-4" />
            {t("insurance.settings")}
          </Button>
          <Button
            onClick={() => importInputRef.current?.click()}
            type="button"
            variant="outline"
          >
            <FileUp className="h-4 w-4" />
            {t("insurance.import.button")}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                disabled={policies.length === 0 || exportingPdf}
                type="button"
                variant="outline"
              >
                <FileDown className="h-4 w-4" />
                {t("insurance.export.button")}
                <ChevronDown className="h-4 w-4 opacity-60" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => void exportCsv()}>
                <FileSpreadsheet />
                {t("insurance.export.csv")}
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => void exportPdf()}>
                <FileText />
                {t("insurance.export.pdf")}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          <input
            accept="application/json,.json"
            aria-label={t("insurance.import.button")}
            className="hidden"
            data-testid="insurance-import-input"
            onChange={(change) => {
              void previewImport(change.target.files?.[0]);
              change.target.value = "";
            }}
            ref={importInputRef}
            tabIndex={-1}
            type="file"
          />
          <Button onClick={() => setEditing(null)}>
            <Plus className="h-4 w-4" />
            {t("common.new")}
          </Button>
        </div>
        <ButtonGroup<InsuranceTab>
          aria-label={t("insurance.views")}
          className="mt-3"
          onValueChange={setTab}
          options={[
            {
              value: "policies",
              label: t("insurance.tab.policies"),
              icon: <List className="h-4 w-4" />,
            },
            {
              value: "schedule",
              label: t("insurance.tab.schedule"),
              icon: <CalendarClock className="h-4 w-4" />,
            },
            {
              value: "stats",
              label: t("insurance.tab.stats"),
              icon: <BarChart3 className="h-4 w-4" />,
            },
          ]}
          role="tablist"
          value={tab}
        />
      </header>

      {tab === "policies" ? (
        <PoliciesTable
          emptyAction={newButton}
          onDelete={setPendingDelete}
          onEdit={setEditing}
          onView={setViewing}
          summaries={summaries}
          today={today}
        />
      ) : tab === "schedule" ? (
        <ScheduleView
          currency={fx.baseCurrency}
          onView={setViewing}
          outlook={payoutOutlook(policies, today, birthDates)}
          paymentTotal={
            insuranceStats(policies, today, birthDates, fx).nextYearTotal
          }
          payments={upcomingPayments(policies, today, birthDates)}
        />
      ) : (
        <StatsView
          onView={setViewing}
          stats={insuranceStats(policies, today, birthDates, fx)}
          summaries={summaries}
        />
      )}

      <DetailModal
        actions={
          viewing && (
            <>
              <Button
                onClick={() => setPendingDelete(viewing)}
                type="button"
                variant="destructive"
              >
                <Trash2 className="h-4 w-4" />
                {t("common.delete")}
              </Button>
              <Button
                className="ml-auto"
                onClick={() => {
                  setViewing(null);
                  setEditing(viewing);
                }}
                type="button"
                variant="outline"
              >
                <Pencil className="h-4 w-4" />
                {t("common.edit")}
              </Button>
            </>
          )
        }
        onClose={() => setViewing(null)}
        open={viewing !== null}
        title={viewing?.name ?? ""}
      >
        {viewing && <PolicyDetailView item={viewing} />}
      </DetailModal>

      <DetailModal
        onClose={() => setShowSettings(false)}
        open={showSettings}
        title={t("insurance.settings")}
      >
        <div className="p-5">
          <InsuranceSettingsPanel />
        </div>
      </DetailModal>

      <DetailModal
        actions={
          <>
            <Button
              onClick={() => {
                setImportPlan(null);
                setImportError(null);
              }}
              type="button"
              variant="outline"
            >
              {t("common.cancel")}
            </Button>
            {importPlan ? (
              <Button
                className="ml-auto"
                disabled={importPlan.added + importPlan.updated === 0}
                onClick={() => void confirmImport(importPlan)}
                type="button"
              >
                {t("insurance.import.confirm")}
              </Button>
            ) : null}
          </>
        }
        onClose={() => {
          setImportPlan(null);
          setImportError(null);
        }}
        open={importPlan !== null || importError !== null}
        title={t("insurance.import.title")}
      >
        <div className="space-y-2 p-5 text-sm">
          {importError ? (
            <p className="text-destructive" role="alert">
              {importError}
            </p>
          ) : importPlan ? (
            <>
              <p>
                {t("insurance.import.summary", {
                  added: importPlan.added,
                  updated: importPlan.updated,
                })}
              </p>
              {importPlan.skipped > 0 ? (
                <p className="text-muted-foreground">
                  {tp("insurance.import.skipped", importPlan.skipped)}
                </p>
              ) : null}
            </>
          ) : null}
        </div>
      </DetailModal>

      <ConfirmDeleteDialog
        itemName={pendingDelete?.name ?? ""}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) void handleDelete(pendingDelete);
        }}
        open={pendingDelete !== null}
      />
      {exportingPdf
        ? createPortal(
            <PolicyReport
              birthDates={birthDates}
              stats={insuranceStats(policies, today, birthDates, fx)}
              summaries={summaries}
              today={today}
              upcoming={upcomingPayments(policies, today, birthDates)}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
