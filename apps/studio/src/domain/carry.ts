// Keep the cards where the person put them while the flow's structure changes (a step added, removed, wrapped, undone).
// Positions are kept by a card's place in the flow ("2", "3.0.1"), and a new step shifts the places of those after it,
// so the old and new plans are lined up by what the cards are, and each position follows its card.

import type { Direction } from "./direction";
import { layoutPlan } from "./layout";
import { pathsOf, type Spot, type Spots } from "./layout-file";
import type { Plan, Step } from "./plan";

/** Where a grid cell goes on screen (the canvas knows the card size). */
export type Cell = (col: number, row: number, direction: Direction) => Spot;

type Entry = { id: string; path: string; sign: string };

const sign = (step: Step): string => (step.kind === "agent" ? `agent:${step.agent}` : step.kind === "check" ? `check:${step.name}` : step.kind);

/** Every card but the start, in reading order, with what it is. */
function entries(plan: Plan): Entry[] {
  const kinds = new Map<string, string>();
  const walk = (steps: Step[]) => steps.forEach((step) => {
    kinds.set(step.id, sign(step));
    if (step.kind === "branch") { walk(step.then); walk(step.else); }
    else if (step.kind === "loop" || step.kind === "for") walk(step.body);
  });
  walk(plan.steps);
  return [...pathsOf(plan)].filter(([id]) => id !== "start").map(([id, path]) => ({ id, path, sign: kinds.get(id)! }));
}

/** Pairs of indexes (old, new) of cards that are the same card before and after: the longest run of equal signs, in order. */
function align(before: Entry[], after: Entry[]): [number, number][] {
  const n = before.length;
  const m = after.length;
  const table = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      table[i]![j] = before[i]!.sign === after[j]!.sign ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < n && j < m; ) {
    if (before[i]!.sign === after[j]!.sign) pairs.push([i++, j++]);
    else if (table[i + 1]![j]! >= table[i]![j + 1]!) i++;
    else j++;
  }
  return pairs;
}

export type Carry = { oldPlan: Plan; newPlan: Plan; spots: Spots; direction: Direction; cell: Cell; expected?: Spot | null };

/**
 * The positions for the new plan: every card that was there keeps where it was (or where the automatic layout had it, so
 * nothing jumps when the flow changes), a card that is new goes where `expected` says, else next to the card before it.
 * Returns null when the structure did not change.
 */
export function carrySpots({ oldPlan, newPlan, spots, direction, cell, expected = null }: Carry): Spots | null {
  const before = entries(oldPlan);
  const after = entries(newPlan);
  const pairs = align(before, after);
  if (pairs.length === before.length && pairs.length === after.length) return null;

  const oldGraph = layoutPlan(oldPlan);
  const newGraph = layoutPlan(newPlan);
  const cellOf = (graph: ReturnType<typeof layoutPlan>, id: string) => graph.nodes.find((n) => n.id === id)!;
  const at = (graph: ReturnType<typeof layoutPlan>, id: string) => cell(cellOf(graph, id).col, cellOf(graph, id).row, direction);

  // Where every new card goes, by its id.
  const place = new Map<string, Spot>([["start", spots.start ?? at(newGraph, "start")]]);
  for (const [i, j] of pairs) place.set(after[j]!.id, spots[before[i]!.path] ?? at(oldGraph, before[i]!.id));
  const fresh = after.filter((entry) => !place.has(entry.id));
  for (const entry of fresh) {
    if (expected && fresh.length === 1) { place.set(entry.id, expected); continue; }
    // Next to the card it follows, as far from it as the automatic layout would put it.
    const from = newGraph.edges.find((e) => e.target === entry.id && place.has(e.source))?.source;
    const me = at(newGraph, entry.id);
    if (!from) { place.set(entry.id, me); continue; }
    const there = place.get(from)!;
    const was = at(newGraph, from);
    // Where the automatic layout would put it relative to that card, moved sideways until it lands on free ground:
    // the cards after it did not move, so the spot in the line may be taken.
    const across = { x: cell(0, 1, direction).x - cell(0, 0, direction).x, y: cell(0, 1, direction).y - cell(0, 0, direction).y };
    const base = { x: there.x + me.x - was.x, y: there.y + me.y - was.y };
    const taken = (s: Spot) => [...place.values()].some((o) => Math.abs(o.x - s.x) < Math.abs(across.x || across.y) * 0.8 && Math.abs(o.y - s.y) < Math.abs(across.x || across.y) * 0.8);
    let free = base;
    for (let k = 1; taken(free) && k < 20; k++) free = { x: base.x + across.x * k, y: base.y + across.y * k };
    place.set(entry.id, free);
  }
  const out: Spots = {};
  const paths = pathsOf(newPlan);
  for (const [id, spot] of place) out[paths.get(id)!] = { x: Math.round(spot.x), y: Math.round(spot.y) };
  return out;
}
