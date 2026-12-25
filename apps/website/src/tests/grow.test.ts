import { describe, expect, test } from "bun:test";
import { narrow, scene, steps } from "../data/grow";
import { history } from "../data/history";
import { branches, features } from "../data/roadmap";

const widths = [360, 720, 1180];

describe("growing tree", () => {
  test("starts with one version and only grows while history lasts", () => {
    expect(scene(1180, 0).items.map((i) => i.id)).toEqual(["v0-1-0"]);
    for (let n = 1; n < history.length; n++) {
      expect(scene(1180, n).items.length).toBe(n + 1);
      expect(scene(1180, n).top).toBeLessThanOrEqual(scene(1180, n - 1).top);
    }
  });

  test("the plan hangs every feature, and moved ones change place", () => {
    for (const step of [steps - 2, steps - 1]) {
      const revision = step - history.length;
      const ids = scene(1180, step).items.filter((i) => i.kind === "leaf").map((i) => i.id);
      expect(ids.sort()).toEqual(features.filter((f) => f.at[revision] && branches.indexOf(f.at[revision]!) < branches.indexOf("0.14.0")).map((f) => f.id).sort());
    }
    const api = (step: number) => scene(1180, step).items.find((i) => i.id === "api")!;
    expect(api(steps - 1).y).not.toBe(api(steps - 2).y);
  });

  test("no two labels on the same side sit on each other", () => {
    for (const width of widths)
      for (let step = 0; step < steps; step++) {
        const items = scene(width, step).items;
        for (const a of items)
          for (const b of items)
            if (a !== b && a.side === b.side && (a.kind === "studio") === (b.kind === "studio"))
              expect({ width, step, a: a.id, b: b.id, apart: Math.abs(a.y - b.y) >= 20 }).toMatchObject({ apart: true });
      }
  });

  test("on a narrow screen everything on the trunk grows to the right", () => {
    expect(narrow(360)).toBe(true);
    for (const item of scene(360, steps - 1).items) if (item.kind !== "studio") expect(item.side).toBe(1);
  });
});
