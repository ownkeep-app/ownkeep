import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { policyFixture } from "@/test/insurance";
import { useVaultStore } from "@/stores/vault-store";
import { createDefaultModel, type VaultModel } from "@/vault/model";
import { PolicyDetailView } from "./PolicyDetailView";

const pension = policyFixture({
  kind: "理财",
  channel: "支付宝",
  coverageUntil: { date: null, age: 80 },
  guaranteedRate: 3.5,
  surrenderValue: 12000,
  surrenderValueDate: "2026-10-01",
  paymentsStoppedOn: "2025-01-01",
  payouts: [
    {
      id: "p1",
      start: { date: null, age: 60 },
      frequency: "monthly",
      amount: 2000,
      times: null,
      note: "pension",
    },
  ],
  cashValues: [
    { id: "c1", at: { date: "2030-01-01", age: null }, amount: 5000, note: "" },
  ],
  claims: [
    { id: "k1", date: "2024-05-01", amount: 800, description: "Clinic" },
  ],
});

function withBirthDates(birthDates: Record<string, string>): VaultModel {
  const model = createDefaultModel("2026-11-30T00:00:00.000Z");
  model.settings.modules.insurance = { enabled: true, birthDates };
  return model;
}

describe("PolicyDetailView", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 10, 30, 12));
  });

  afterEach(() => {
    vi.useRealTimers();
    useVaultStore.setState({ model: null });
  });

  it("asks for the birthday when payouts are given as ages", () => {
    render(<PolicyDetailView item={pension} />);
    expect(screen.getByText("Critical illness · 理财")).toBeVisible();
    expect(
      screen.getByText("Set Sam's birthday to turn ages into dates."),
    ).toBeVisible();
    expect(screen.getAllByText("At 60").length).toBeGreaterThan(0);
    expect(screen.getByText("At 80")).toBeVisible();
    expect(screen.getByText("支付宝")).toBeVisible();
    expect(screen.getByText("3.5%")).toBeVisible();
    expect(screen.getByText(/12,000 as of Oct 1, 2026/)).toBeVisible();
    expect(screen.getByText("Jan 1, 2025")).toBeVisible();
    expect(screen.getByText("5 of 5 paid, 0 to go")).toBeVisible();
    expect(screen.getByText("Claims (1)")).toBeVisible();
    expect(screen.getByText("Clinic")).toBeVisible();
  });

  it("turns ages into dates once the birthday is known", () => {
    useVaultStore.setState({ model: withBirthDates({ Sam: "1990-04-01" }) });
    render(<PolicyDetailView item={pension} />);
    expect(screen.getAllByText("Apr 1, 2050 (age 60)").length).toBeGreaterThan(
      0,
    );
    expect(screen.queryByText(/Set Sam's birthday/)).not.toBeInTheDocument();
  });

  it("shows a plain lifelong policy", () => {
    render(
      <PolicyDetailView
        item={policyFixture({
          paymentFrequency: "single",
          policyNumber: "",
          policyholder: "",
          insured: "",
          surrenderValue: 900,
        })}
      />,
    );
    expect(screen.getByText("Single payment")).toBeVisible();
    expect(screen.getAllByText("For life").length).toBeGreaterThan(0);
    expect(screen.queryByText(/Policy number/)).not.toBeInTheDocument();
    expect(screen.getByText(/900$/)).toBeVisible();
  });

  it("shows a renewing policy's plan, count and cover", () => {
    const renewing = policyFixture({
      renewal: "auto",
      paymentYears: 1,
      firstPaymentDate: "2024-12-15",
    });
    const { unmount } = render(<PolicyDetailView item={renewing} />);
    expect(screen.getByText("Yearly · Auto-renew (auto-debit)")).toBeVisible();
    expect(screen.getByText("2 paid, renews each period")).toBeVisible();
    expect(screen.getByText("Auto-renews")).toBeVisible();
    expect(screen.getByText("Dec 15, 2026")).toBeVisible();
    unmount();

    render(
      <PolicyDetailView
        item={{
          ...renewing,
          renewal: "manual",
          paymentsStoppedOn: "2026-01-01",
        }}
      />,
    );
    expect(screen.getByText("Dec 14, 2026")).toBeVisible();
  });
});
