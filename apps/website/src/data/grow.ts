// Where everything on the growing tree is at a given moment. Pure: the drawing is in scripts/grow.ts.
import { history } from "./history";
import { branches, features, revisions } from "./roadmap";

/** One step per published version, then one per revision of the plan. */
export const steps = history.length + revisions.length;

export type Kind = "release" | "pre" | "studio" | "version" | "leaf" | "stable";
/** `x,y` is where it sits, `fromX,fromY` where its twig leaves the wood. y grows downwards; the ground is 0. */
export type Item = { id: string; kind: Kind; x: number; y: number; fromX: number; fromY: number; side: 1 | -1; state?: string };
export type Scene = {
  items: Item[];
  /** top of the published trunk, top of the planned one, the highest thing drawn */
  trunk: number; planned: number; top: number;
  studio: { x: number; from: number; to: number } | null;
};

const ROW = 40, SMALL = 28, LEAF = 30;
export const narrow = (width: number) => width < 720;

/** Versions from the ground up, then those with no number, then ideas. */
const upwards = branches.filter((b) => b !== "0.14.0").reverse();

export function scene(width: number, step: number): Scene {
  const small = narrow(width);
  const trunkX = small ? 74 : Math.round(width / 2);
  const studioX = small ? 30 : trunkX - 250;
  const reach = small ? 24 : 56;
  const items: Item[] = [];
  let y = -30, side: 1 | -1 = -1, trunk = 0;
  let studio: Scene["studio"] = null;

  const next = (): 1 | -1 => (small ? 1 : (side = side === 1 ? -1 : 1));

  history.forEach((release, n) => {
    if (n > step) return;
    y -= release.kind === "release" ? ROW : SMALL;
    if (release.kind === "studio") {
      if (!studio) {
        // room for the branch to leave the trunk above the last version's words
        y -= ROW;
        studio = { x: studioX, from: trunk - 4, to: y };
      }
      studio.to = y;
      items.push({ id: release.id, kind: "studio", x: studioX, y, fromX: studioX, fromY: y, side: -1 });
      return;
    }
    trunk = y;
    // beside the Studio branch, the trunk's own leaves keep to the right
    const s: 1 | -1 = release.date >= "2026-12-20" ? (side = 1) : next();
    items.push({ id: release.id, kind: release.kind, x: trunkX + s * reach, y: y - 8, fromX: trunkX, fromY: y + 10, side: s });
  });

  let planned = trunk, top = y;
  const revision = step - history.length;
  if (revision >= 0) {
    y -= 20;
    for (const branch of upwards) {
      const here = features.filter((f) => f.at[revision] === branch);
      if (!here.length) continue;
      y -= ROW + 8;
      const node = y;
      items.push({ id: `b-${branch}`, kind: "version", x: trunkX, y: node, fromX: trunkX, fromY: node, side: 1 });
      y -= 6;
      here.forEach((f, i) => {
        const s: 1 | -1 = small || i % 2 === 0 ? 1 : -1;
        // a pair shares a height, one leaf to each side
        if (small || i % 2 === 0) y -= LEAF;
        items.push({ id: f.id, kind: "leaf", x: trunkX + s * reach, y, fromX: trunkX, fromY: node, side: s, state: f.state });
      });
    }
    y -= ROW + 16;
    items.push({ id: "v1", kind: "stable", x: trunkX, y, fromX: trunkX, fromY: y, side: 1 });
    planned = top = y;
  }
  return { items, trunk, planned, top, studio };
}
