import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { policyFixture } from "@/test/insurance";
import { useVaultStore } from "@/stores/vault-store";
import { createDefaultModel } from "@/vault/model";
import { insuranceModule } from "./module";

const DetailView = insuranceModule.DetailView!;
const EditView = insuranceModule.EditView!;
const SettingsPanel = insuranceModule.SettingsPanel!;

describe("insuranceModule surface", () => {
  afterEach(() => useVaultStore.setState({ model: null }));

  it("builds index entries and renders its views", () => {
    const policy = policyFixture();
    expect(insuranceModule.buildIndex([policy, { junk: true }])).toHaveLength(
      1,
    );
    expect(insuranceModule.createEmpty()).toEqual([]);

    const list = render(<insuranceModule.ListView items={[policy]} />);
    expect(screen.getByRole("heading", { name: "Insurance" })).toBeVisible();
    list.unmount();

    const detail = render(<DetailView item={policy} />);
    expect(
      screen.getByRole("heading", { name: "Lifetime Care" }),
    ).toBeVisible();
    detail.unmount();

    render(<EditView item={policy} onCancel={() => {}} onSave={() => {}} />);
    expect(screen.getByRole("heading", { name: "Edit policy" })).toBeVisible();
  });

  it("ignores items that aren't policies", () => {
    const { container } = render(<DetailView item={{ nope: true }} />);
    expect(container).toBeEmptyDOMElement();
    render(
      <EditView item={{ nope: true }} onCancel={() => {}} onSave={() => {}} />,
    );
    expect(screen.getByRole("heading", { name: "New policy" })).toBeVisible();
  });

  it("lists insured people in the settings panel", () => {
    const empty = render(<SettingsPanel />);
    expect(
      screen.getByText("Add a policy with an insured person first."),
    ).toBeVisible();
    empty.unmount();

    const model = createDefaultModel("2026-11-30T00:00:00.000Z");
    model.settings.modules.insurance = {
      enabled: true,
      birthDates: { Kim: "2001-01-01" },
    };
    model.modules.insurance = [policyFixture(), { junk: true }];
    useVaultStore.setState({ model });
    render(<SettingsPanel />);
    expect(screen.getByLabelText("Birthday of Sam")).toBeVisible();
    expect(screen.getByLabelText("Birthday of Kim")).toBeVisible();
  });

  it("edits the insurer list, refusing an empty one", async () => {
    const user = userEvent.setup();
    const updateInsuranceSettings = vi.fn(async () => {});
    const original = useVaultStore.getState().updateInsuranceSettings;
    useVaultStore.setState({
      model: createDefaultModel("2026-11-30T00:00:00.000Z"),
      updateInsuranceSettings,
    });
    render(<SettingsPanel />);
    const field = screen.getByLabelText("Insurers");

    await user.click(field);
    await user.tab();
    expect(updateInsuranceSettings).not.toHaveBeenCalled();

    await user.clear(field);
    await user.tab();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Keep at least one insurer.",
    );
    expect(updateInsuranceSettings).not.toHaveBeenCalled();

    await user.type(field, " 太平洋 {enter}平安{enter}太平洋");
    await user.tab();
    expect(updateInsuranceSettings).toHaveBeenCalledWith({
      companyOptions: ["太平洋", "平安"],
    });
    expect(field).toHaveValue("太平洋\n平安");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    useVaultStore.setState({ updateInsuranceSettings: original });
  });

  it("edits the kind list", async () => {
    const user = userEvent.setup();
    const updateInsuranceSettings = vi.fn(async () => {});
    const original = useVaultStore.getState().updateInsuranceSettings;
    useVaultStore.setState({
      model: createDefaultModel("2026-11-30T00:00:00.000Z"),
      updateInsuranceSettings,
    });
    render(<SettingsPanel />);
    const field = screen.getByLabelText("Kinds of cover");
    expect(field).toHaveValue("理财\n消费\n社保");
    await user.type(field, "{enter}年金");
    await user.tab();
    expect(updateInsuranceSettings).toHaveBeenCalledWith({
      kindOptions: ["理财", "消费", "社保", "年金"],
    });
    useVaultStore.setState({ updateInsuranceSettings: original });
  });

  it("edits the purchase channel list", async () => {
    const user = userEvent.setup();
    const updateInsuranceSettings = vi.fn(async () => {});
    const original = useVaultStore.getState().updateInsuranceSettings;
    useVaultStore.setState({
      model: createDefaultModel("2026-11-30T00:00:00.000Z"),
      updateInsuranceSettings,
    });
    render(<SettingsPanel />);
    const field = screen.getByLabelText("Purchase channels");
    expect(field).toHaveValue("支付宝\n微信\n银行\n代理人");
    await user.type(field, "{enter}官网");
    await user.tab();
    expect(updateInsuranceSettings).toHaveBeenCalledWith({
      channelOptions: ["支付宝", "微信", "银行", "代理人", "官网"],
    });
    useVaultStore.setState({ updateInsuranceSettings: original });
  });

  it("tolerates a non-array slice", () => {
    const model = createDefaultModel("2026-11-30T00:00:00.000Z");
    model.modules.insurance = { broken: true };
    useVaultStore.setState({ model });
    render(<SettingsPanel />);
    expect(
      screen.getByText("Add a policy with an insured person first."),
    ).toBeVisible();
    render(<EditView onCancel={() => {}} onSave={() => {}} />);
  });
});
