import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { pickDate } from "@/test/date-picker";
import { policyFixture } from "@/test/insurance";
import { useVaultStore } from "@/stores/vault-store";
import { createDefaultModel } from "@/vault/model";
import { PolicyEditView } from "./PolicyEditView";
import type { InsurancePolicy } from "./types";

describe("PolicyEditView", () => {
  beforeEach(() => {
    useVaultStore.setState({
      model: {
        ...createDefaultModel("2026-11-30T00:00:00.000Z"),
        modules: { insurance: [policyFixture()] },
      },
    });
  });

  afterEach(() => useVaultStore.setState({ model: null }));

  it("picks the insurer from the preset list and suggests known people", () => {
    const { unmount } = render(
      <PolicyEditView onCancel={() => {}} onSave={() => {}} />,
    );
    const company = screen.getByLabelText("Insurer");
    expect(company).toHaveValue("太平洋");
    expect(
      [...company.querySelectorAll("option")].map((option) => option.value),
    ).toEqual(["太平洋", "中信保诚", "中国"]);
    unmount();

    // A stored insurer outside the list stays selectable.
    render(
      <PolicyEditView
        item={policyFixture()}
        onCancel={() => {}}
        onSave={() => {}}
      />,
    );
    expect(screen.getByLabelText("Insurer")).toHaveValue("Acme Life");
    const insured = screen.getByLabelText("Insured");
    const people = document.getElementById(insured.getAttribute("list")!)!;
    expect(people.querySelector('option[value="Sam"]')).not.toBeNull();
  });

  it("edits every section and saves the rows", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(policy: InsurancePolicy) => void>();
    render(<PolicyEditView onCancel={() => {}} onSave={onSave} />);

    await user.type(screen.getByLabelText("Plan name"), "Pension");
    await user.type(screen.getByLabelText("Policy number"), "P-9");
    await user.selectOptions(screen.getByLabelText("Insurer"), "中信保诚");
    await user.selectOptions(screen.getByLabelText("Type"), "annuity");
    await user.selectOptions(screen.getByLabelText("Status"), "paidUp");
    expect(screen.getByLabelText("Kind")).toHaveValue("理财");
    await user.selectOptions(screen.getByLabelText("Kind"), "社保");
    expect(screen.getByLabelText("Bought via")).toHaveValue("");
    await user.selectOptions(screen.getByLabelText("Bought via"), "银行");
    await user.type(screen.getByLabelText("Policyholder"), "Alex");
    await user.type(screen.getByLabelText("Insured"), "Sam");
    await user.type(screen.getByLabelText("Beneficiary"), "Kim");
    await user.type(screen.getByLabelText("Sum insured"), "100k");
    await user.selectOptions(screen.getByLabelText("E-contract type"), "link");
    await user.type(
      screen.getByLabelText("E-contract"),
      "https://insurer.example/p9",
    );
    await user.type(screen.getByLabelText("Premium"), "36000");
    await user.selectOptions(screen.getByLabelText("Currency"), "USD");
    await user.selectOptions(
      screen.getByLabelText("Payment frequency"),
      "monthly",
    );
    await user.type(screen.getByLabelText("Years to pay"), "3");
    await pickDate(user, "First payment", "2022-09-02");
    await pickDate(user, "Payments stopped on", "2024-01-01");
    await user.type(
      screen.getByLabelText("Paid from (card / account)"),
      "Bank 0581",
    );
    await user.selectOptions(
      screen.getByLabelText("How Covered until is given"),
      "age",
    );
    await user.type(screen.getByLabelText("Covered until"), "80");
    await user.type(screen.getByLabelText("Guaranteed rate (%/yr)"), "3.5");
    await user.type(
      screen.getByLabelText("Expected floating rate (%/yr)"),
      "1",
    );
    await user.type(screen.getByLabelText("Surrender value now"), "50000");
    await pickDate(user, "Surrender value as of", "2026-11-01");
    await user.type(screen.getByLabelText("Cover"), "Pension at 60");

    await user.click(screen.getByRole("button", { name: "Add payout" }));
    await user.selectOptions(
      screen.getByLabelText("How Payout 1 starts is given"),
      "age",
    );
    await user.type(screen.getByLabelText("Payout 1 starts"), "60");
    await user.selectOptions(
      screen.getByLabelText("Payout 1 frequency"),
      "yearly",
    );
    await user.type(screen.getByLabelText("Payout 1 amount"), "24000");
    await user.type(screen.getByLabelText("Payout 1 times"), "10");
    await user.type(screen.getByLabelText("Payout 1 note"), "pension");
    await user.click(screen.getByRole("button", { name: "Add payout" }));
    await user.selectOptions(
      screen.getByLabelText("Payout 2 frequency"),
      "once",
    );
    expect(screen.queryByLabelText("Payout 2 times")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Remove payout 2" }));

    await user.click(screen.getByRole("button", { name: "Add stage" }));
    await user.type(screen.getByLabelText("Stage 1 at"), "20");
    await user.type(screen.getByLabelText("Stage 1 amount"), "143600");
    await user.type(screen.getByLabelText("Stage 1 note"), "lump sum");
    await user.click(screen.getByRole("button", { name: "Add stage" }));
    await user.click(screen.getByRole("button", { name: "Remove stage 2" }));

    await user.click(screen.getByRole("button", { name: "Add claim" }));
    await pickDate(user, "Claim 1 date", "2025-05-01");
    await user.type(screen.getByLabelText("Claim 1 amount"), "800");
    await user.type(screen.getByLabelText("Claim 1 description"), "Clinic");
    await user.click(screen.getByRole("button", { name: "Add claim" }));
    await user.click(screen.getByRole("button", { name: "Remove claim 2" }));

    await user.type(screen.getByLabelText("Notes"), "check yearly");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({
      name: "Pension",
      policyNumber: "P-9",
      company: "中信保诚",
      type: "annuity",
      status: "paidUp",
      kind: "社保",
      channel: "银行",
      eContract: { type: "link", url: "https://insurer.example/p9" },
      policyholder: "Alex",
      insured: "Sam",
      beneficiary: "Kim",
      sumInsured: "100k",
      premium: 36000,
      currency: "USD",
      paymentFrequency: "monthly",
      paymentYears: 3,
      firstPaymentDate: "2022-09-02",
      paymentsStoppedOn: "2024-01-01",
      paymentAccount: "Bank 0581",
      coverageUntil: { date: null, age: 80 },
      guaranteedRate: 3.5,
      expectedRate: 1,
      surrenderValue: 50000,
      surrenderValueDate: "2026-11-01",
      coverage: "Pension at 60",
      payouts: [
        {
          start: { date: null, age: 60 },
          frequency: "yearly",
          amount: 24000,
          times: 10,
          note: "pension",
        },
      ],
      cashValues: [
        { at: { date: null, age: 20 }, amount: 143600, note: "lump sum" },
      ],
      claims: [{ date: "2025-05-01", amount: 800, description: "Clinic" }],
      notes: "check yearly",
    });
  });

  it("picks a payout start date and locks years for a single payment", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(policy: InsurancePolicy) => void>();
    render(
      <PolicyEditView
        item={policyFixture()}
        onCancel={() => {}}
        onSave={onSave}
      />,
    );

    await user.selectOptions(
      screen.getByLabelText("Payment frequency"),
      "single",
    );
    expect(screen.getByLabelText("Years to pay")).toBeDisabled();
    expect(screen.getByLabelText("Years to pay")).toHaveValue("1");

    await user.click(screen.getByRole("button", { name: "Add payout" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText(/Each payout needs a start/)).toBeVisible();
    await pickDate(user, "Payout 1 starts", "2040-01-01");
    await user.type(screen.getByLabelText("Payout 1 amount"), "2000");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      paymentFrequency: "single",
      paymentYears: 1,
      payouts: [
        {
          start: { date: "2040-01-01", age: null },
          frequency: "monthly",
          amount: 2000,
          times: null,
        },
      ],
    });
  });

  it("drops the years and cover end for a policy that renews itself", async () => {
    const user = userEvent.setup();
    const onSave = vi.fn<(policy: InsurancePolicy) => void>();
    render(
      <PolicyEditView
        item={policyFixture({
          paymentFrequency: "single",
          coverageUntil: { date: "2030-01-01", age: null },
        })}
        onCancel={() => {}}
        onSave={onSave}
      />,
    );

    expect(screen.getByLabelText("Renewal")).toHaveValue("none");
    await user.selectOptions(screen.getByLabelText("Renewal"), "auto");
    const frequency = screen.getByLabelText("Payment frequency");
    expect(frequency).toHaveValue("yearly");
    expect(
      [...frequency.querySelectorAll("option")].map((option) => option.value),
    ).toEqual(["yearly", "monthly"]);
    expect(screen.queryByLabelText("Years to pay")).not.toBeInTheDocument();
    expect(screen.queryByText("Covered until")).not.toBeInTheDocument();

    await user.selectOptions(frequency, "monthly");
    await user.selectOptions(screen.getByLabelText("Renewal"), "manual");
    expect(frequency).toHaveValue("monthly");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onSave.mock.calls[0][0]).toMatchObject({
      renewal: "manual",
      paymentFrequency: "monthly",
      paymentYears: 1,
      coverageUntil: { date: null, age: null },
    });
  });
});
