import { describe, expect, it } from "vitest";

import {
  categoryColorClass,
  outlineColorClass,
  personColorClass,
} from "./category-color";

describe("name colours", () => {
  it("gives a name the same colour every time", () => {
    expect(categoryColorClass("Acme Life")).toBe(
      categoryColorClass("Acme Life"),
    );
    expect(personColorClass("Sam")).toBe(personColorClass("Sam"));
  });

  it("tints people without the status badge colours", () => {
    for (const name of [
      "Sam",
      "Alex",
      "Kim",
      "Lee",
      "Jo",
      "Max",
      "Ana",
      "Bo",
    ]) {
      expect(personColorClass(name)).toMatch(/^bg-\w+-500\/\d+ text-\w+-800 /);
      expect(personColorClass(name)).not.toMatch(/emerald|sky/);
    }
    expect(personColorClass("Sam")).not.toBe(personColorClass("Alex"));
  });

  it("gives the default kinds outlines in hues no family badge uses", () => {
    const outlines = ["理财", "消费", "社保"].map(outlineColorClass);
    expect(new Set(outlines).size).toBe(3);
    for (const outline of outlines)
      expect(outline).toMatch(/^border-\w+-500\/60 /);
  });
});
