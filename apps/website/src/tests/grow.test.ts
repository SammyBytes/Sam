import { describe, expect, test } from "bun:test";
import { branch, foliage } from "../data/bark";
import { camera, narrow, roots, scene, steps } from "../data/grow";
import { history } from "../data/history";
import { change, features, isReleased } from "../data/roadmap";

const widths = [360, 720, 1180];

describe("shapes", () => {
  test("foliage is the same every time, and a branch not yet grown has no length", () => {
    expect(foliage("v0-1-0", 8, 20, 10)).toEqual(foliage("v0-1-0", 8, 20, 10));
    expect(foliage("v0-2-0", 8, 20, 10)).not.toEqual(foliage("v0-1-0", 8, 20, 10));
    const curve = [{ x: 0, y: 0 }, { x: 0, y: -10 }, { x: 10, y: -20 }, { x: 40, y: -20 }] as const;
    expect(branch([...curve], 4, 1, 0)).not.toContain("40");
    expect(branch([...curve], 4, 1, 1)).toContain("40 ");
    expect(branch([...curve], 4, 1)).not.toContain("NaN");
  });
});

describe("growing tree", () => {
  test("starts with one version and only grows while history lasts", () => {
    expect(scene(1180, 0).items.map((i) => i.id)).toEqual([...roots.map((r) => `root-${r}`), "v0-1-0"]);
    for (let n = 1; n < history.length; n++) {
      expect(scene(1180, n).items.length).toBe(roots.length + n + 1);
      expect(scene(1180, n).top).toBeLessThanOrEqual(scene(1180, n - 1).top);
    }
  });

  test("the plan hangs every feature not yet released, and moved ones change place", () => {
    for (let step = history.length; step < steps; step++) {
      const revision = step - history.length;
      const ids = scene(1180, step).items.filter((i) => i.kind === "leaf").map((i) => i.id);
      expect(ids.sort()).toEqual(features.filter((f) => f.at[revision] && !isReleased(f.at[revision]!)).map((f) => f.id).sort());
      const place = (id: string, at: number) => scene(1180, at).items.find((i) => i.id === id);
      for (const f of features)
        if (change(f, revision)?.kind === "moved" && place(f.id, step) && place(f.id, step - 1))
          expect(place(f.id, step)!.y).not.toBe(place(f.id, step - 1)!.y);
    }
  });

  test("the camera never loses the newest growth above the window", () => {
    for (const [width, height] of [[1180, 640], [720, 460], [390, 590]] as const)
      for (let step = 0; step < steps; step++) {
        const target = scene(width, step);
        const eye = camera(target, width, height, step);
        const windowTop = eye.cy - height / (2 * eye.z);
        const highest = Math.min(...target.items.filter((i) => i.kind !== "root").map((i) => i.y));
        expect({ width, step, inSight: highest - windowTop >= 20 }).toEqual({ width, step, inSight: true });
      }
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
