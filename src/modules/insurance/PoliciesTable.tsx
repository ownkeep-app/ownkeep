import { useMemo, useState } from "react";

import { Eye, Pencil, Search, Trash2 } from "lucide-react";

import { CategoryBadge } from "@/components/CategoryBadge";
import { ClearFiltersButton } from "@/components/ClearFiltersButton";
import { EmptyState } from "@/components/EmptyState";
import { ListItemTitle } from "@/components/ListItemTitle";
import { RowActionsMenu } from "@/components/RowActionsMenu";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  ActionsTableHead,
  IndexTableCell,
  IndexTableHead,
  SortableTableHead,
} from "@/components/ui/sortable-table-head";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useClearFiltersOnEscape } from "@/hooks/use-clear-filters-on-escape";
import { useT } from "@/i18n";
import {
  nextSortState,
  stableSortBy,
  type SortState,
  type SortValue,
} from "@/lib/table-sort";
import { cn } from "@/lib/utils";
import { companies, insuredPeople, kinds } from "./logic";
import {
  CompanyMarker,
  PersonBadge,
  PolicyKindBadge,
  PolicyStatusBadge,
  ROW_BADGE_ALIGN,
} from "./parts";
import { PolicyTimelineCell, TimelineAxis } from "./PolicyTimeline";
import { PremiumCell } from "./PremiumCell";
import type { PolicySummary } from "./schedule";
import { policyTimeline, timelineScale } from "./timeline";
import { POLICY_STATUSES, POLICY_TYPES, type InsurancePolicy } from "./types";

/** "In force" and "ended" group the statuses; a single status narrows further. */
const STATE_FILTERS = ["inForce", "ended", ...POLICY_STATUSES] as const;
type StateFilter = (typeof STATE_FILTERS)[number] | "";

/** How long the tooltip waits on hover; short, since reading the exact days is the point of it. */
const TOOLTIP_DELAY_MS = 150;

type SortColumn =
  "name" | "company" | "insured" | "status" | "kind" | "premium" | "timeline";

const STATUS_RANK = Object.fromEntries(
  POLICY_STATUSES.map((status, index) => [status, index]),
) as Record<PolicySummary["status"], number>;

function sortValue(summary: PolicySummary, column: SortColumn): SortValue {
  const { policy, progress } = summary;
  if (column === "name") return policy.name;
  if (column === "company") return policy.company;
  if (column === "insured") return policy.insured;
  if (column === "status") return STATUS_RANK[summary.status];
  if (column === "kind") return policy.kind;
  if (column === "premium") return policy.premium;
  // The timeline is sorted by what needs doing first: the next premium.
  return progress.nextPaymentDate;
}

/** In force first, then the soonest premium, then by name. */
function defaultOrder(a: PolicySummary, b: PolicySummary): number {
  if (a.inactive !== b.inactive) return a.inactive ? 1 : -1;
  const aNext = a.progress.nextPaymentDate ?? "9999";
  const bNext = b.progress.nextPaymentDate ?? "9999";
  return (
    aNext.localeCompare(bNext) || a.policy.name.localeCompare(b.policy.name)
  );
}

function matchesState(summary: PolicySummary, filter: StateFilter): boolean {
  if (filter === "") return true;
  if (filter === "inForce") return !summary.inactive;
  if (filter === "ended") return summary.inactive;
  return summary.status === filter;
}

export function PoliciesTable({
  summaries,
  onView,
  onEdit,
  onDelete,
  emptyAction,
  today,
}: {
  summaries: PolicySummary[];
  /** `YYYY-MM-DD` the summaries were derived on. */
  today: string;
  onView: (policy: InsurancePolicy) => void;
  onEdit: (policy: InsurancePolicy) => void;
  onDelete: (policy: InsurancePolicy) => void;
  emptyAction: React.ReactNode;
}) {
  const { t } = useT();
  const [query, setQuery] = useState("");
  const [company, setCompany] = useState("");
  const [kind, setKind] = useState("");
  const [insured, setInsured] = useState("");
  const [state, setState] = useState<StateFilter>("");
  const [type, setType] = useState("");
  const [sort, setSort] = useState<SortState<SortColumn> | null>(null);

  const policies = useMemo(() => summaries.map((s) => s.policy), [summaries]);
  const companyOptions = useMemo(() => companies(policies), [policies]);
  const kindOptions = useMemo(() => kinds(policies), [policies]);
  const insuredOptions = useMemo(() => insuredPeople(policies), [policies]);

  const filtersActive = Boolean(
    query.trim() || company || kind || insured || state || type,
  );
  const clearFilters = () => {
    setQuery("");
    setCompany("");
    setKind("");
    setInsured("");
    setState("");
    setType("");
  };
  useClearFiltersOnEscape(filtersActive, clearFilters);

  const visible = useMemo(() => {
    const term = query.trim().toLowerCase();
    const filtered = summaries.filter(
      (summary) =>
        (!company || summary.policy.company.trim() === company) &&
        (!kind || summary.policy.kind.trim() === kind) &&
        (!insured || summary.policy.insured.trim() === insured) &&
        (!type || summary.policy.type === type) &&
        matchesState(summary, state) &&
        (!term ||
          [
            summary.policy.name,
            summary.policy.policyNumber,
            summary.policy.company,
            summary.policy.insured,
            summary.policy.policyholder,
            summary.policy.beneficiary,
            summary.policy.paymentAccount,
            summary.policy.coverage,
            summary.policy.notes,
          ]
            .join(" ")
            .toLowerCase()
            .includes(term)),
    );
    const ordered = [...filtered].sort(defaultOrder);
    return sort ? stableSortBy(ordered, sort, sortValue) : ordered;
  }, [summaries, query, company, kind, insured, state, type, sort]);

  const timelines = useMemo(
    () =>
      new Map(
        visible.map((summary) => [
          summary.policy.id,
          policyTimeline(summary, today),
        ]),
      ),
    [visible, today],
  );
  // Fitted to the rows shown, so a filter zooms the axis in on just those policies.
  const scale = useMemo(
    () =>
      timelineScale(
        [...timelines.values()].filter((timeline) => timeline !== null),
        today,
      ),
    [timelines, today],
  );

  const handleSort = (column: SortColumn) =>
    setSort((current) => nextSortState(current, column));
  const head = (column: SortColumn, label: string, className: string) => (
    <SortableTableHead
      className={cn("px-3", className)}
      column={column}
      label={label}
      onSort={handleSort}
      sort={sort}
    />
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-border p-4">
        <Select
          aria-label={t("insurance.filter.company")}
          className="w-full sm:w-44"
          onChange={(event) => setCompany(event.target.value)}
          value={company}
        >
          <option value="">{t("insurance.filter.allCompanies")}</option>
          {companyOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("insurance.filter.kind")}
          className="w-full sm:w-32"
          onChange={(event) => setKind(event.target.value)}
          value={kind}
        >
          <option value="">{t("insurance.filter.allKinds")}</option>
          {kindOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("insurance.filter.insured")}
          className="w-full sm:w-36"
          onChange={(event) => setInsured(event.target.value)}
          value={insured}
        >
          <option value="">{t("insurance.filter.allInsured")}</option>
          {insuredOptions.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("insurance.filter.state")}
          className="w-full sm:w-32"
          onChange={(event) => setState(event.target.value as StateFilter)}
          value={state}
        >
          <option value="">{t("insurance.filter.allStates")}</option>
          {STATE_FILTERS.map((option) => (
            <option key={option} value={option}>
              {t(
                option === "inForce" || option === "ended"
                  ? `insurance.filter.${option}`
                  : `insurance.status.${option}`,
              )}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t("insurance.filter.type")}
          className="w-full sm:w-32"
          onChange={(event) => setType(event.target.value)}
          value={type}
        >
          <option value="">{t("insurance.filter.allTypes")}</option>
          {POLICY_TYPES.map((option) => (
            <option key={option} value={option}>
              {t(`insurance.type.${option}`)}
            </option>
          ))}
        </Select>
        <label className="relative block min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            aria-label={t("insurance.filter.search")}
            className="pl-9"
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t("insurance.filter.search")}
            value={query}
          />
        </label>
        {filtersActive ? <ClearFiltersButton onClear={clearFilters} /> : null}
      </div>

      {visible.length === 0 ? (
        filtersActive ? (
          <EmptyState
            description={t("insurance.noMatchesBody")}
            title={t("common.noMatches")}
          />
        ) : (
          <EmptyState
            action={emptyAction}
            description={t("insurance.emptyBody")}
            title={t("insurance.emptyTitle")}
          />
        )
      ) : (
        <TooltipProvider delayDuration={TOOLTIP_DELAY_MS}>
          <Table
            // Below this width the timeline gets too cramped to read; the pane scrolls sideways instead.
            className="min-w-[1080px] table-fixed"
            wrapperClassName="min-h-0 flex-1"
          >
            <TableHeader className="sticky top-0 z-10 bg-background text-xs uppercase text-muted-foreground">
              <TableRow>
                <IndexTableHead />
                {head("name", t("insurance.field.name"), "w-[17%]")}
                {head("company", t("insurance.field.company"), "w-[8%]")}
                {head("insured", t("insurance.field.insured"), "w-[8%]")}
                {head("status", t("field.status"), "w-[8%]")}
                {head("kind", t("insurance.field.kind"), "w-[7%]")}
                {head("premium", t("insurance.field.premium"), "w-[9%]")}
                <SortableTableHead
                  className="h-auto w-[42%] px-3 py-1"
                  column="timeline"
                  label={t("insurance.timeline.title")}
                  onSort={handleSort}
                  sort={sort}
                >
                  <TimelineAxis scale={scale} today={today} />
                </SortableTableHead>
                <ActionsTableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((summary, index) => {
                const { policy } = summary;
                const dimmed =
                  summary.inactive &&
                  "text-muted-foreground opacity-60 grayscale";
                return (
                  <TableRow
                    className={cn("hover:bg-accent/40", dimmed)}
                    data-inactive={summary.inactive || undefined}
                    key={policy.id}
                  >
                    <IndexTableCell index={index + 1} />
                    <TableCell className="px-3 py-2">
                      <div className="flex min-w-0 items-center gap-2">
                        <CompanyMarker company={policy.company} />
                        <div className="min-w-0">
                          <ListItemTitle
                            className="block truncate"
                            onOpen={() => onView(policy)}
                          >
                            {policy.name}
                          </ListItemTitle>
                          <p className="truncate text-xs text-muted-foreground">
                            {policy.policyNumber ||
                              t(`insurance.type.${policy.type}`)}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <CategoryBadge
                        category={policy.company}
                        className={ROW_BADGE_ALIGN}
                      />
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <PersonBadge name={policy.insured} />
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <PolicyStatusBadge status={summary.status} />
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <PolicyKindBadge kind={policy.kind} />
                    </TableCell>
                    <TableCell className="relative px-3 py-2">
                      <PremiumCell summary={summary} />
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      <PolicyTimelineCell
                        scale={scale}
                        summary={summary}
                        timeline={timelines.get(policy.id) ?? null}
                        today={today}
                      />
                    </TableCell>
                    <TableCell className="px-2 py-2">
                      <RowActionsMenu
                        actions={[
                          {
                            label: t("common.view"),
                            icon: <Eye className="h-4 w-4" />,
                            onSelect: () => onView(policy),
                          },
                          {
                            label: t("common.edit"),
                            icon: <Pencil className="h-4 w-4" />,
                            onSelect: () => onEdit(policy),
                          },
                          {
                            label: t("common.delete"),
                            icon: <Trash2 className="h-4 w-4" />,
                            destructive: true,
                            onSelect: () => onDelete(policy),
                          },
                        ]}
                        label={t("common.actionsFor", { name: policy.name })}
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TooltipProvider>
      )}
    </div>
  );
}
