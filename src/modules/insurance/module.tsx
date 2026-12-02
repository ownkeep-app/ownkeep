import { ShieldCheck } from "lucide-react";

import type { FeatureModule } from "@/modules/types";
import { InsuranceSettingsPanel } from "./InsuranceSettings";
import { InsuranceListView } from "./InsuranceModule";
import { buildInsuranceIndex, insurancePolicies, readPolicy } from "./logic";
import { PolicyDetailView } from "./PolicyDetailView";
import { PolicyEditView } from "./PolicyEditView";
import { INSURANCE_MODULE_ID } from "./types";

export const insuranceModule: FeatureModule = {
  id: INSURANCE_MODULE_ID,
  titleKey: "module.insurance",
  icon: <ShieldCheck className="h-4 w-4" />,
  enabledByDefault: true,
  searchableByDefault: false,
  scopePrefix: "i",
  createEmpty: () => [],
  buildIndex: (items) => buildInsuranceIndex(insurancePolicies(items)),
  ListView: ({ items, focusItemId, onFocusItemHandled }) => (
    <InsuranceListView
      focusItemId={focusItemId}
      items={insurancePolicies(items)}
      onFocusItemHandled={onFocusItemHandled}
    />
  ),
  DetailView: ({ item }) => {
    const policy = readPolicy(item);
    return policy ? <PolicyDetailView item={policy} /> : null;
  },
  EditView: ({ item, onSave, onCancel }) => (
    <PolicyEditView
      item={readPolicy(item) ?? undefined}
      onCancel={onCancel}
      onSave={onSave}
    />
  ),
  SettingsPanel: InsuranceSettingsPanel,
};
