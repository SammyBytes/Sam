// Where the person put the cards, kept next to the flow in `<file>.sb.layout.json` so the `.sb` stays clean in git.
//
// Positions are keyed by the card's place in the flow (its path: "2", "3.0.1"), not by its id: ids contain
// line numbers, which move whenever the file is edited. They are kept per direction, because a flow read
// top to bottom and left to right are different drawings.

import type { Direction } from "./direction";
import type { Plan, Step } from "./plan";
import type { NewStep } from "./rewrite/insert";

export type Spot = { x: number; y: number };
/** Positions of one drawing of one flow, by path. */
export type Spots = Record<string, Spot>;
/** A step the person put on the canvas but has not tied to the flow yet: it is not in the `.sb`, only here. */
export type Draft = { id: string; step: NewStep; x: number; y: number };
export type LayoutFile = { version: 1; flows: Record<string, Partial<Record<Direction, Spots>>>; drafts?: Record<string, Draft[]> };

export const emptyLayout = (): LayoutFile => ({ version: 1, flows: {} });

/** The path of every card of the plan, by id: the start card is "start"; steps are their index, nested with dots. */
export function pathsOf(plan: Plan): Map<string, string> {
  const paths = new Map<string, string>([["start", "start"]]);
  const walk = (steps: Step[], prefix: string) =>
    steps.forEach((step, index) => {
      const path = prefix ? `${prefix}.${index}` : String(index);
      paths.set(step.id, path);
      if (step.kind === "branch") {
        walk(step.then, `${path}.then`);
        walk(step.else, `${path}.else`);
      } else if (step.kind === "loop" || step.kind === "for") {
        walk(step.body, `${path}.body`);
      }
    });
  walk(plan.steps, "");
  return paths;
}

const isSpot = (value: unknown): value is Spot =>
  typeof value === "object" && value !== null && Number.isFinite((value as Spot).x) && Number.isFinite((value as Spot).y);

const KINDS = new Set(["agent", "check", "branch", "for", "loop"]);
const isDraft = (value: unknown): value is Draft => {
  const d = value as Draft;
  return typeof d === "object" && d !== null && typeof d.id === "string" && Number.isFinite(d.x) && Number.isFinite(d.y) && typeof d.step === "object" && d.step !== null && KINDS.has(d.step.kind);
};

/** Reads the file's text. Anything unreadable or unexpected is an empty layout: it is only a preference, never an error. */
export function parseLayout(text: string | null): LayoutFile {
  if (!text) return emptyLayout();
  try {
    const raw = JSON.parse(text) as { version?: unknown; flows?: Record<string, Record<string, Record<string, unknown>>> };
    if (raw.version !== 1 || typeof raw.flows !== "object" || raw.flows === null) return emptyLayout();
    const layout = emptyLayout();
    for (const [flow, list] of Object.entries((raw as { drafts?: Record<string, unknown[]> }).drafts ?? {})) {
      const drafts = (Array.isArray(list) ? list : []).filter(isDraft).map((d) => ({ id: d.id, step: d.step, x: d.x, y: d.y }));
      if (drafts.length) (layout.drafts ??= {})[flow] = drafts;
    }
    for (const [flow, drawings] of Object.entries(raw.flows)) {
      for (const direction of ["down", "right"] as const) {
        const spots = Object.fromEntries(Object.entries(drawings?.[direction] ?? {}).filter(([, v]) => isSpot(v)).map(([k, v]) => [k, { x: (v as Spot).x, y: (v as Spot).y }]));
        if (Object.keys(spots).length) (layout.flows[flow] ??= {})[direction] = spots;
      }
    }
    return layout;
  } catch {
    return emptyLayout();
  }
}

/** The positions chosen for this flow and direction (`{}` when none). */
export const spotsFor = (layout: LayoutFile, flow: string, direction: Direction): Spots => layout.flows[flow]?.[direction] ?? {};

/** A copy of the layout with this drawing's positions replaced; no positions removes the drawing (and the flow, then). */
export function withSpots(layout: LayoutFile, flow: string, direction: Direction, spots: Spots): LayoutFile {
  const flows = { ...layout.flows };
  const drawings = { ...flows[flow] };
  if (Object.keys(spots).length) drawings[direction] = spots;
  else delete drawings[direction];
  if (Object.keys(drawings).length) flows[flow] = drawings;
  else delete flows[flow];
  return { ...layout, version: 1, flows };
}

/** The steps put on the canvas but not tied to the flow yet. */
export const draftsFor = (layout: LayoutFile, flow: string): Draft[] => layout.drafts?.[flow] ?? [];

/** A copy of the layout with this flow's drafts replaced. */
export function withDrafts(layout: LayoutFile, flow: string, drafts: Draft[]): LayoutFile {
  const all = { ...layout.drafts };
  if (drafts.length) all[flow] = drafts;
  else delete all[flow];
  return { ...layout, ...(Object.keys(all).length ? { drafts: all } : { drafts: undefined }) };
}

/** The file's text, or `null` when there is nothing to keep (the file should then not exist). */
export const serializeLayout = (layout: LayoutFile): string | null =>
  Object.keys(layout.flows).length || Object.keys(layout.drafts ?? {}).length ? `${JSON.stringify(layout, null, 2)}\n` : null;
