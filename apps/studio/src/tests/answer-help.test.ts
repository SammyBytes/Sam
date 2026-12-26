// The ready-made answers and who reads each part of an answer.
import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { RECIPES } from "../core/recipes";
import { uses } from "../core/uses";
import type { Flow } from "../core/types";

test("every ready-made answer has named fields and its words in both languages", () => {
  for (const lang of ["en", "es"]) {
    const ftl = readFileSync(join(import.meta.dir, "..", "i18n", `${lang}.ftl`), "utf8");
    for (const r of RECIPES) for (const key of [`recipe-${r.id} =`, `recipe-${r.id}-for =`]) expect(ftl).toContain(key);
  }
  for (const r of RECIPES) expect(r.fields().every((f) => f.name.length > 0)).toBe(true);
});

test("says who reads each field, and which nobody does", () => {
  const step = (name: string, more: object = {}) => ({ name, prompt: "", list: "", result: "", cond: { ref: "" }, fields: [], ...more });
  const flow = { steps: { a: step("Reviewer", { fields: [{ name: "approved" }, { name: "why" }] }), b: step("Decide", { cond: { ref: "Reviewer.approved" } }) } } as unknown as Flow;
  expect(uses(flow, "a")).toEqual([{ field: "approved", by: ["Decide"] }, { field: "why", by: [] }]);
});
