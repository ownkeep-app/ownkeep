import { describe, expect, it } from "vitest";

import { TAG_ICON_KEYS, TAG_ICONS } from "./tag-icons";

describe("tag icons", () => {
  it("keeps every key earlier vaults may have stored", () => {
    for (const key of [
      "tag",
      "hash",
      "pill",
      "syringe",
      "stethoscope",
      "thermometer",
      "heart-pulse",
      "heart",
      "activity",
      "moon",
      "bed",
      "sun",
      "brain",
      "smile",
      "frown",
      "ruler",
      "weight",
      "baby",
      "droplet",
      "coffee",
      "utensils",
      "dumbbell",
      "footprints",
      "star",
    ]) {
      expect(TAG_ICONS[key], key).toBeDefined();
    }
  });

  it("offers the default tag icon first, under kebab-case keys", () => {
    expect(TAG_ICON_KEYS[0]).toBe("tag");
    for (const key of TAG_ICON_KEYS)
      expect(key).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});
