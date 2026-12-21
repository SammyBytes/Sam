import { expect, test } from "bun:test";
import { addableGroups, filterGroups } from "./addable";
import type { Library } from "./library";

const LIBRARY: Library = { providers: [], schemas: [], checks: ["Lint"], agents: [{ name: "Reviewer", runs: "runner", via: "claude", model: null }] };

test("lists agents, checks and the control steps", () => {
  expect(addableGroups(LIBRARY).map((g) => g.title)).toEqual(["Ask an agent", "Run a check", "Decide and repeat"]);
  expect(addableGroups(null).map((g) => g.title)).toEqual(["Decide and repeat"]);
});

test("filters by every word typed, in the label or the hint", () => {
  const found = filterGroups(addableGroups(LIBRARY), "rev claude");
  expect(found.flatMap((g) => g.items.map((i) => i.label))).toEqual(["Reviewer"]);
  expect(filterGroups(addableGroups(LIBRARY), "nothing here")).toEqual([]);
  expect(filterGroups(addableGroups(LIBRARY), "  ")).toEqual(addableGroups(LIBRARY));
});
