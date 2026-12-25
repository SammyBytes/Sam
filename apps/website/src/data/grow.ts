// Where everything on the growing tree is at a given moment. Pure: the drawing is in scripts/grow.ts.
import { at, reaching, type Curve } from "./bark";
import { history } from "./history";
import { branches, features, isReleased, revisions } from "./roadmap";

/** One step per published version, then one per revision of the plan. */
export const steps = history.length + revisions.length;

/** What Sam stands on, shallowest first. */
export const roots = ["curiosity", "lexer", "parser", "schemas", "bun"] as const;

export type Kind = "release" | "pre" | "studio" | "version" | "leaf" | "stable" | "now" | "root";
/** `x,y` is where it sits, `fromX,fromY` where its branch leaves the wood. y grows downwards; the ground is 0. */
export type Item = { id: string; kind: Kind; x: number; y: number; fromX: number; fromY: number; side: 1 | -1; state?: string };
export type Scene = {
  items: Item[];
  /** top of the published trunk, top of the planned one, the highest thing drawn */
  trunk: number; planned: number; top: number;
  /** one limb, leaning out of the trunk; `grown` is how much of it exists yet */
  studio: { curve: Curve; grown: number } | null;
};

const ROW = 40, SMALL = 28, LEAF = 30;
export const narrow = (width: number) => width < 720;

/** No tree grows ruler-straight. */
export const trunkAt = (width: number, y: number): number =>
  narrow(width) ? 74 + Math.sin(y / 130) * 4 : Math.round(width / 2) + Math.sin(y / 170) * 16;

const alphas = history.filter((h) => h.kind === "studio").length;

/** Studio's limb: out and up in one sweep from the trunk at `from`, `height` tall. */
const limb = (width: number, from: number, height: number): Curve => {
  const x = trunkAt(width, from);
  const out = narrow(width) ? -44 : -270 * Math.min(1, width / 1180);
  return [
    { x, y: from },
    { x: x + out * 0.3, y: from - height * 0.38 },
    { x: x + out * 0.72, y: from - height * 0.66 },
    { x: x + out, y: from - height },
  ];
};

/** Versions from the ground up, then those with no number, then ideas. */
const upwards = branches.filter((b) => !isReleased(b)).reverse();

// while Studio's limb is leaning out, the trunk's own branches keep to the other side
const firstStudio = history.findIndex((h) => h.kind === "studio");
const lastStudio = history.map((h) => h.kind).lastIndexOf("studio");

export function scene(width: number, step: number): Scene {
  const small = narrow(width);
  const items: Item[] = [];
  let y = -70, side: 1 | -1 = -1, trunk = 0;
  let studio: Scene["studio"] = null;
  const next = (): 1 | -1 => (small ? 1 : (side = side === 1 ? -1 : 1));

  roots.forEach((root, i) => {
    const s = next();
    const depth = 40 + i * 27;
    const out = small ? 34 : 90 + i * 34;
    items.push({ id: `root-${root}`, kind: "root", x: trunkAt(width, 0) + s * out, y: depth, fromX: trunkAt(width, 0) + s * 5, fromY: -2, side: s });
  });
  side = -1;

  history.forEach((release, n) => {
    if (n > step) return;
    y -= release.kind === "pre" ? SMALL : release.kind === "studio" ? ROW - 4 : ROW;
    if (release.kind === "studio") {
      // room for the limb to lean out above the last version's words
      if (!studio) y -= ROW;
      const curve = studio?.curve ?? limb(width, trunk - 4, trunk - 4 - (y - (ROW - 4) * (alphas - 1)));
      const grown = reaching(curve, y);
      studio = { curve, grown };
      const x = at(curve, grown).x;
      items.push({ id: release.id, kind: "studio", x, y, fromX: x, fromY: y, side: -1 });
      return;
    }
    trunk = y;
    // beside the Studio limb, the trunk's own branches keep to the right
    const s: 1 | -1 = firstStudio >= 0 && n >= firstStudio - 1 && n <= lastStudio + 1 ? (side = 1) : next();
    // the oldest branches are the longest, as on a real tree
    const reach = small ? 30 : (Math.max(120, 300 - n * 9) + (n % 3) * 26) * Math.min(1, width / 1180);
    const fromY = y + (small ? 34 : 72);
    items.push({ id: release.id, kind: release.kind, x: trunkAt(width, y) + s * reach, y, fromX: trunkAt(width, fromY), fromY, side: s });
  });

  let planned = trunk, top = y;
  const revision = step - history.length;
  if (revision >= 0) {
    y -= ROW + 4;
    items.push({ id: "now", kind: "now", x: trunkAt(width, y), y, fromX: trunkAt(width, y), fromY: y, side: 1 });
    for (const branch of upwards) {
      const here = features.filter((f) => f.at[revision] === branch);
      if (!here.length) continue;
      y -= ROW + 16;
      const node = y;
      items.push({ id: `b-${branch}`, kind: "version", x: trunkAt(width, node), y: node, fromX: trunkAt(width, node), fromY: node, side: 1 });
      y -= 8;
      here.forEach((f, i) => {
        const s: 1 | -1 = small || i % 2 === 0 ? 1 : -1;
        // a pair shares a height, one leaf to each side
        if (small || i % 2 === 0) y -= LEAF;
        const reach = small ? 34 : 90 + ((i * 53) % 110);
        items.push({ id: f.id, kind: "leaf", x: trunkAt(width, node) + s * reach, y, fromX: trunkAt(width, node), fromY: node, side: s, state: f.state });
      });
    }
    y -= ROW + 24;
    items.push({ id: "v1", kind: "stable", x: trunkAt(width, y), y, fromX: trunkAt(width, y), fromY: y, side: 1 });
    planned = top = y;
  }
  return { items, trunk, planned, top, studio };
}

/** The point in the middle of the window, and how close it is. */
export type Eye = { cx: number; cy: number; z: number };

/**
 * Where to look in a `width` by `height` window: close on a sapling and further back as it grows,
 * always with the newest growth in sight. `whole` steps back to see all of it.
 */
export function camera(target: Scene, width: number, height: number, step: number, whole = false): Eye {
  const small = narrow(width);
  // the ground, with the roots under it
  const bottom = 175;
  const across = (z: number) => (small ? trunkAt(width, 0) - 74 + width / (2 * z) : trunkAt(width, 0));
  if (whole) {
    const top = target.top - 50;
    const z = Math.min(1, height / (bottom - top));
    return { cx: across(z), cy: (top + bottom) / 2, z };
  }
  if (step >= history.length) {
    // the plan appears all at once above the trunk, so frame it from its highest point down
    const top = target.top - 40;
    const today = target.items.find((i) => i.kind === "now")!.y + 90;
    const z = Math.max(0.7, Math.min(1, height / (today - top)));
    return { cx: across(z), cy: top + height / (2 * z), z };
  }
  const z = Math.max(1, Math.min(small ? 1 : 1.5, height / (bottom - target.top + 50)));
  const tip = Math.min(...target.items.map((i) => i.y));
  // the ground stays at the foot of the window until the tree outgrows it
  return { cx: across(z), cy: Math.min(bottom - height / (2 * z), tip + (height / z) * 0.22), z };
}
