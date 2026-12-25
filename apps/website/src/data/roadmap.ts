// The plan, with its history. The data is roadmap.json: a feature has one place per revision.
// Words are road-<id>-title and road-<id>-text in src/i18n/*.ftl. See docs/roadmap-standard.md.
import { history } from "./history";
import data from "./roadmap.json";
import { compare } from "./versions";

/** A version such as "0.15.0", "later" (decided, no version) or "ideas" (being explored). */
export type Branch = string;
export type State = "shipped" | "ready" | "partial" | "planned" | "idea";
export type Feature = { id: string; state: State; at: (Branch | null)[]; pr?: number };

export const revisions: { id: string; date: string }[] = data.revisions;
export const features = data.features as Feature[];

/** The last version that came out. */
export const released = history.filter((h) => h.kind === "release").at(-1)!.name.slice(1);

const versions = [...new Set(features.flatMap((f) => f.at))].filter((b): b is string => !!b && /^\d/.test(b));

/** Top of the tree first: what is furthest away. */
export const branches: Branch[] = ["ideas", "later", ...versions.sort((a, b) => compare(b, a))];

export const isReleased = (branch: Branch): boolean => /^\d/.test(branch) && compare(branch, released) <= 0;

export type Stage = "ideas" | "later" | "released" | "next" | "planned";
export const stage = (branch: Branch): Stage => {
  if (branch === "ideas" || branch === "later") return branch;
  if (isReleased(branch)) return "released";
  return branch === branches.filter((b) => /^\d/.test(b) && !isReleased(b)).at(-1) ? "next" : "planned";
};

/** What changed for a feature when the plan became revision `n`. */
export const change = (f: Feature, n: number): { kind: "new" } | { kind: "moved"; from: Branch } | null => {
  if (n === 0) return null;
  const before = f.at[n - 1], now = f.at[n];
  if (!now) return null;
  if (!before) return { kind: "new" };
  return before === now ? null : { kind: "moved", from: before };
};
