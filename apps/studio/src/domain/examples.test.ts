import { expect, test } from "bun:test";
import { availableExamples } from "./examples";

test("offers the examples that exist, in display order, with their paths", () => {
  const found = availableExamples(["/app/examples/full_pipeline.sb", "C:\\app\\examples\\studio_tour.sb", "/app/examples/other.sb"]);
  expect(found.map((e) => e.file)).toEqual(["studio_tour.sb", "full_pipeline.sb"]);
  expect(found[0]!.path).toBe("C:\\app\\examples\\studio_tour.sb");
});

test("offers nothing when none are bundled", () => {
  expect(availableExamples([])).toEqual([]);
});
