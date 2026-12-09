import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pickDate } from "@/test/date-picker";
import { policyFixture } from "@/test/insurance";
import { chooseRowAction, confirmDelete } from "@/test/row-actions";
import { useVaultStore } from "@/stores/vault-store";
import { createDefaultModel } from "@/vault/model";
import { toastError, toastSuccess } from "@/lib/toast";
import { vaultApi } from "@/vault/api";
import { InsuranceListView } from "./InsuranceModule";

vi.mock("@/lib/toast", () => ({
  toastError: vi.fn(),
  toastSuccess: vi.fn(),
}));

vi.mock("@/vault/api", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/vault/api")>();
  return {
    ...original,
    vaultApi: { ...original.vaultApi, exportCsv: vi.fn(), exportPdf: vi.fn() },
  };
});

const actions = {
  saveInsurancePolicy: useVaultStore.getState().saveInsurancePolicy,
  deleteInsurancePolicy: useVaultStore.getState().deleteInsurancePolicy,
  importInsurance: useVaultStore.getState().importInsurance,
  updateInsuranceSettings: useVaultStore.getState().updateInsuranceSettings,
};

const lifetime = policyFixture();
const pension = policyFixture({
  id: "policy-2",
  name: "Pension Plus",
  policyNumber: "P-002",
  company: "Beta Assurance",
  type: "annuity",
  insured: "Alex",
  kind: "理财",
  premium: 5000,
  paymentYears: 3,
  coverageUntil: { date: null, age: 80 },
  payouts: [
    {
      id: "plan-1",
      start: { date: "2027-01-01", age: null },
      frequency: "monthly",
      amount: 2000,
      times: null,
      note: "pension",
    },
    {
      id: "plan-2",
      start: { date: null, age: 60 },
      frequency: "once",
      amount: 9000,
      times: null,
      note: "",
    },
  ],
});
const accident = policyFixture({
  id: "policy-3",
  name: "Old Accident",
  policyNumber: "",
  type: "accident",
  status: "expired",
  premium: 300,
  paymentYears: 1,
});
const items = [accident, pension, lifetime];

const saveInsurancePolicy = vi.fn(async () => {});
const deleteInsurancePolicy = vi.fn(async () => {});
const importInsurance = vi.fn(async () => {});
const updateInsuranceSettings = vi.fn(async () => {});

function rowNames() {
  return screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("button")[0].textContent);
}

describe("InsuranceListView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
    vi.clearAllMocks();
    useVaultStore.setState({
      model: {
        ...createDefaultModel("2026-11-30T00:00:00.000Z"),
        modules: { insurance: items },
      },
      saveInsurancePolicy,
      deleteInsurancePolicy,
      importInsurance,
      updateInsuranceSettings,
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    useVaultStore.setState({ ...actions, model: null });
  });

  it("lists policies in force first and greys out ended ones", () => {
    render(<InsuranceListView items={items} />);
    expect(screen.getByText("3 policies · 2 in force")).toBeVisible();
    expect(rowNames()).toEqual([
      "Lifetime Care",
      "Pension Plus",
      "Old Accident",
    ]);
    const ended = screen
      .getByRole("button", { name: "Old Accident" })
      .closest("tr")!;
    expect(ended).toHaveAttribute("data-inactive", "true");
    expect(within(ended).getByText("Expired")).toBeVisible();
    const paying = screen
      .getByRole("button", { name: "Lifetime Care" })
      .closest("tr")!;
    expect(within(paying).getByText("Paying")).toBeVisible();
    expect(within(paying).getByText("消费")).toBeVisible();
    expect(
      within(
        screen.getByRole("button", { name: "Pension Plus" }).closest("tr")!,
      ).getByText("理财"),
    ).toBeVisible();
    expect(within(paying).getByText("7/10")).toBeVisible();
    const timeline = within(paying).getByTestId("policy-timeline");
    expect(timeline).toHaveAccessibleName(
      expect.stringContaining("Paid: 7/10 · 70%"),
    );
    expect(timeline).toHaveAccessibleName(
      expect.stringContaining("Next premium: Mar 1, 2027 · in 91 days"),
    );
    const paidUp = screen
      .getByRole("button", { name: "Pension Plus" })
      .closest("tr")!;
    // The status badge and the timeline caption.
    expect(within(paidUp).getAllByText("Paid up")).toHaveLength(2);
    expect(within(paidUp).getByTestId("policy-timeline")).toHaveAccessibleName(
      expect.stringContaining("First payout: Jan 1, 2027"),
    );
    expect(within(paidUp).getByText("At 80")).toBeVisible();
    expect(within(paying).getByText("For life")).toBeVisible();
  });

  it("filters by insurer, person, status, type and text, then clears", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);

    await user.selectOptions(
      screen.getByLabelText("Filter by insurer"),
      "Beta Assurance",
    );
    expect(rowNames()).toEqual(["Pension Plus"]);
    await user.click(screen.getByRole("button", { name: /clear filters/i }));

    await user.selectOptions(screen.getByLabelText("Filter by kind"), "理财");
    expect(rowNames()).toEqual(["Pension Plus"]);
    await user.click(screen.getByRole("button", { name: /clear filters/i }));

    await user.selectOptions(screen.getByLabelText("Filter by insured"), "Sam");
    expect(rowNames()).toEqual(["Lifetime Care", "Old Accident"]);
    await user.selectOptions(
      screen.getByLabelText("Filter by status"),
      "ended",
    );
    expect(rowNames()).toEqual(["Old Accident"]);
    await user.selectOptions(
      screen.getByLabelText("Filter by status"),
      "inForce",
    );
    expect(rowNames()).toEqual(["Lifetime Care"]);
    await user.selectOptions(
      screen.getByLabelText("Filter by status"),
      "active",
    );
    expect(rowNames()).toEqual(["Lifetime Care"]);
    await user.click(screen.getByRole("button", { name: /clear filters/i }));

    await user.selectOptions(
      screen.getByLabelText("Filter by type"),
      "annuity",
    );
    expect(rowNames()).toEqual(["Pension Plus"]);
    await user.click(screen.getByRole("button", { name: /clear filters/i }));

    await user.type(screen.getByLabelText("Search policies"), "p-002");
    expect(rowNames()).toEqual(["Pension Plus"]);
    await user.type(screen.getByLabelText("Search policies"), "zzz");
    expect(screen.getByText("No policy matches these filters.")).toBeVisible();
  });

  it("sorts by any column", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);
    const header = (name: string) =>
      screen.getByRole("button", {
        name: new RegExp(`^Sort ${name} (ascending|descending)$`, "i"),
      });

    await user.click(header("Premium"));
    expect(rowNames()).toEqual([
      "Old Accident",
      "Lifetime Care",
      "Pension Plus",
    ]);
    for (const column of [
      "Plan name",
      "Insurer",
      "Insured",
      "Status",
      "Payments and cover",
    ]) {
      await user.click(header(column));
      expect(rowNames()).toHaveLength(3);
    }
    // The one 理财 policy sits at one end and moves to the other when the sort flips.
    await user.click(header("Kind"));
    const ascending = rowNames().indexOf("Pension Plus");
    expect([0, 2]).toContain(ascending);
    await user.click(header("Kind"));
    expect(rowNames().indexOf("Pension Plus")).toBe(2 - ascending);
  });

  it("views, edits and deletes a policy", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);

    await user.click(screen.getByRole("button", { name: "Lifetime Care" }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Policy number: P-001")).toBeVisible();
    await user.click(within(dialog).getByRole("button", { name: "Edit" }));
    expect(screen.getByRole("heading", { name: "Edit policy" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveInsurancePolicy).toHaveBeenCalledWith(
      expect.objectContaining({ id: "policy-1", name: "Lifetime Care" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("heading", { name: "Insurance" })).toBeVisible(),
    );

    await chooseRowAction(user, "Pension Plus", "View");
    await user.click(screen.getByRole("button", { name: "Delete" }));
    await confirmDelete(user);
    expect(deleteInsurancePolicy).toHaveBeenCalledWith("policy-2");

    await chooseRowAction(user, "Old Accident", "Edit");
    await user.click(
      within(screen.getByRole("group", { name: /form actions/i })).getByRole(
        "button",
        {
          name: "Cancel",
        },
      ),
    );
    await chooseRowAction(user, "Old Accident", "Delete");
    await confirmDelete(user);
    expect(deleteInsurancePolicy).toHaveBeenCalledWith("policy-3");
  });

  it("creates a policy after validation", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={[]} />);

    expect(screen.getByText("No policies yet")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "New policy" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Plan name is required.")).toBeVisible();

    await user.type(screen.getByLabelText("Plan name"), "Family Health");
    await user.type(screen.getByLabelText("Premium"), "1200");
    await user.type(screen.getByLabelText("Years to pay"), "20");
    await pickDate(user, "First payment", "2026-06-01");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(saveInsurancePolicy).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Family Health",
        premium: 1200,
        paymentYears: 20,
        firstPaymentDate: "2026-06-01",
      }),
    );
  });

  it("shows the next twelve months of premiums and payouts", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);
    await user.click(screen.getByRole("tab", { name: "Next 12 months" }));

    const payments = screen.getByRole("region", {
      name: "Premiums due in the next 12 months",
    });
    expect(within(payments).getByText("Mar 1, 2027")).toBeVisible();
    expect(
      within(payments).getAllByText(/1,000$/, { selector: "span" }),
    ).toHaveLength(2);

    const payouts = screen.getByRole("region", {
      name: "Payouts in the next 12 months",
    });
    expect(
      within(payouts).getByText(
        /From Jan 1, 2027, collect .*2,000 a month for life from Pension Plus/,
      ),
    ).toBeVisible();
    expect(
      within(payouts).getByText(
        /1 payout is given as an age; set the birthday of Alex/,
      ),
    ).toBeVisible();
    await user.click(
      within(payments).getByRole("button", { name: "Lifetime Care" }),
    );
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("shows empty schedule cards when nothing is due", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={[accident]} />);
    await user.click(screen.getByRole("tab", { name: "Next 12 months" }));
    expect(
      screen.getByText("No premiums due in the next 12 months."),
    ).toBeVisible();
    expect(screen.getByText("No payouts in the next 12 months.")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Statistics" }));
    const byYear = screen.getByRole("region", { name: "Premiums by year" });
    expect(
      within(byYear).getByRole("img", { name: /2020: paid/ }),
    ).toBeInTheDocument();
  });

  it("shows premium statistics", async () => {
    const user = userEvent.setup();
    render(
      <InsuranceListView
        items={[
          ...items,
          policyFixture({ id: "eur", name: "Euro plan", currency: "EUR" }),
        ]}
      />,
    );
    await user.click(screen.getByRole("tab", { name: "Statistics" }));
    expect(screen.getByText("Premiums paid")).toBeVisible();
    expect(screen.getByText(/22,300$/)).toBeVisible();
    expect(screen.getByText("3 in force / 4")).toBeVisible();
    expect(screen.getByText(/No FX rate for EUR/)).toBeVisible();
    expect(screen.getByRole("img", { name: /2020: paid/ })).toBeInTheDocument();
    const byPolicy = screen.getByRole("region", { name: "Paid by policy" });
    expect(within(byPolicy).getAllByText(/3,000 to go/)).toHaveLength(2);
    await user.click(
      within(byPolicy).getByRole("button", { name: /Pension Plus/ }),
    );
    expect(screen.getByRole("dialog")).toBeVisible();
  });

  it("imports policies from a JSON file", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);
    const input = screen.getByTestId("insurance-import-input");

    await user.upload(
      input,
      new File([JSON.stringify([{ name: "Imported" }])], "policies.json", {
        type: "application/json",
      }),
    );
    expect(await screen.findByText(/1 new, 0 updated/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Import" }));
    expect(importInsurance).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ name: "Imported" })]),
      {},
    );

    await user.upload(
      input,
      new File(["{oops"], "bad.json", { type: "application/json" }),
    );
    expect(await screen.findByText("The file isn't valid JSON.")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.upload(
      input,
      new File(["{}"], "empty.json", { type: "application/json" }),
    );
    expect(
      await screen.findByText("The file has no policy list."),
    ).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await user.upload(
      input,
      new File([JSON.stringify([{ name: "" }])], "skip.json", {
        type: "application/json",
      }),
    );
    expect(
      await screen.findByText(/1 entry without a plan name was skipped/),
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
  });

  it("reports a non-Error import failure as text", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);
    const file = new File(["[]"], "odd.json");
    Object.defineProperty(file, "text", {
      value: () => Promise.reject("disk gone"),
    });
    fireEvent.change(screen.getByTestId("insurance-import-input"), {
      target: { files: [file] },
    });
    expect(await screen.findByText("disk gone")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
  });

  it("ignores an empty file selection", () => {
    render(<InsuranceListView items={items} />);
    fireEvent.change(screen.getByTestId("insurance-import-input"), {
      target: { files: [] },
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("edits birthdays from the header", async () => {
    const user = userEvent.setup();
    render(<InsuranceListView items={items} />);
    await user.click(
      screen.getByRole("button", { name: "Insurance settings" }),
    );
    expect(screen.getByLabelText("Insurers")).toHaveValue(
      "太平洋\n中信保诚\n中国",
    );
    await pickDate(user, "Birthday of Alex", "1966-02-01");
    expect(updateInsuranceSettings).toHaveBeenCalledWith({
      birthDates: { Alex: "1966-02-01" },
    });
  });

  it("shows cover end as a date with its age once the birthday is known", async () => {
    const user = userEvent.setup();
    const model = createDefaultModel("2026-11-30T00:00:00.000Z");
    model.settings.modules.insurance = {
      enabled: true,
      birthDates: { Alex: "1970-05-01" },
    };
    useVaultStore.setState({
      model: { ...model, modules: { insurance: items } },
    });
    render(<InsuranceListView items={items} />);
    const row = screen
      .getByRole("button", { name: "Pension Plus" })
      .closest("tr")!;
    expect(within(row).getByTestId("policy-timeline")).toHaveAccessibleName(
      expect.stringContaining("Covered until: May 1, 2050 (age 80)"),
    );
    expect(within(row).getByText("At 80")).toBeVisible();

    await user.click(
      screen.getByRole("button", {
        name: /^Sort Payments and cover ascending$/,
      }),
    );
    // Sorted by next premium; paid-up and ended policies have none and keep the default order last.
    expect(rowNames()).toEqual([
      "Lifetime Care",
      "Pension Plus",
      "Old Accident",
    ]);
  });

  it("opens a focused policy once", () => {
    const handled = vi.fn();
    render(
      <InsuranceListView
        focusItemId="policy-2"
        items={items}
        onFocusItemHandled={handled}
      />,
    );
    expect(
      within(screen.getByRole("dialog")).getByText("Policy number: P-002"),
    ).toBeVisible();
    expect(handled).toHaveBeenCalledTimes(1);
  });

  it("ignores a focus request for an unknown policy", () => {
    const handled = vi.fn();
    render(
      <InsuranceListView
        focusItemId="nope"
        items={items}
        onFocusItemHandled={handled}
      />,
    );
    expect(handled).not.toHaveBeenCalled();
  });

  it("exports every policy as CSV from the Export menu and reports where it went", async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    const exportCsv = vi.mocked(vaultApi.exportCsv);
    render(<InsuranceListView items={items} />);
    const chooseCsv = async () => {
      await user.click(screen.getByRole("button", { name: "Export" }));
      await user.click(
        screen.getByRole("menuitem", { name: "CSV spreadsheet" }),
      );
    };

    exportCsv.mockResolvedValueOnce("/Users/me/policies.csv");
    await chooseCsv();
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Exported to /Users/me/policies.csv",
      ),
    );
    const [fileName, contents] = exportCsv.mock.calls[0];
    expect(fileName).toMatch(/^insurance-policies-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(contents.split("\r\n").filter(Boolean)).toHaveLength(
      items.length + 1,
    );

    vi.mocked(toastSuccess).mockClear();
    exportCsv.mockResolvedValueOnce(null);
    await chooseCsv();
    await waitFor(() => expect(exportCsv).toHaveBeenCalledTimes(2));
    expect(toastSuccess).not.toHaveBeenCalled();

    exportCsv.mockRejectedValueOnce("disk full");
    await chooseCsv();
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("disk full"));
  });

  it("prints the report to PDF from the Export menu, then takes it away", async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    const exportPdf = vi.mocked(vaultApi.exportPdf);
    let reportWhilePrinting: Element | null = null;
    let reportParent: Element | null = null;
    exportPdf.mockImplementationOnce(async () => {
      reportWhilePrinting = document.querySelector(".print-report");
      reportParent = reportWhilePrinting?.parentElement ?? null;
      return "/Users/me/policies.pdf";
    });
    render(<InsuranceListView items={items} />);
    expect(document.querySelector(".print-report")).toBeNull();

    await user.click(screen.getByRole("button", { name: "Export" }));
    await user.click(screen.getByRole("menuitem", { name: "PDF report" }));
    await waitFor(() =>
      expect(toastSuccess).toHaveBeenCalledWith(
        "Exported to /Users/me/policies.pdf",
      ),
    );
    expect(exportPdf.mock.calls[0][0]).toMatch(
      /^insurance-policies-\d{4}-\d{2}-\d{2}\.pdf$/,
    );
    // The report sits directly in <body>, where the print stylesheet shows it alone.
    expect(reportWhilePrinting).not.toBeNull();
    expect(reportParent).toBe(document.body);
    expect(reportWhilePrinting!.textContent).toContain("Pension Plus");
    await waitFor(() =>
      expect(document.querySelector(".print-report")).toBeNull(),
    );

    exportPdf.mockRejectedValueOnce("Couldn't create the PDF.");
    await user.click(screen.getByRole("button", { name: "Export" }));
    await user.click(screen.getByRole("menuitem", { name: "PDF report" }));
    await waitFor(() =>
      expect(toastError).toHaveBeenCalledWith("Couldn't create the PDF."),
    );
    expect(document.querySelector(".print-report")).toBeNull();
  });

  it("disables export without policies", () => {
    render(<InsuranceListView items={[]} />);
    expect(screen.getByRole("button", { name: "Export" })).toBeDisabled();
  });
});
