// The ways through a drawing, followed along its wires. A wire ends at a step, or at a point where a branch forks or
// meets; what joins at the same point goes on.
import { type Wire } from "./layout";

type Ends = { from: string; to: string };
const ends = (w: Wire): Ends => ({ from: w.from ?? w.points[0]!.join(), to: w.to ?? w.points.at(-1)!.join() });

/** Everything that leads to a step and everything it leads to: the steps, and the wires by their place in the list. */
export function path(wires: Wire[], step: string): { steps: Set<string>; wires: Set<number> } {
  const all = wires.map(ends);
  const steps = new Set([step]), used = new Set<number>();
  for (const [near, far] of [["from", "to"], ["to", "from"]] as const) {
    const seen = new Set([step]);
    for (const at of seen) {
      all.forEach((w, i) => {
        if (w[near] !== at) return;
        used.add(i);
        seen.add(w[far]);
        if (wires[i]![far]) steps.add(w[far]);
      });
    }
  }
  return { steps, wires: used };
}

/**
 * The first steps reached from one, going on or going back. The way out of a circle comes before the way round it,
 * so following the first one gets through.
 */
export function next(wires: Wire[], step: string, back = false): string[] {
  const near = back ? "to" : "from", far = back ? "from" : "to";
  const found: string[] = [];
  const seen = new Set<string>();
  const walk = (at: string) => {
    const onward = wires.map((_, i) => i).filter((i) => ends(wires[i]!)[near] === at).sort((a, b) => Number(wires[a]!.curve ?? false) - Number(wires[b]!.curve ?? false));
    for (const i of onward) {
      const w = wires[i]!, key = ends(w)[far];
      if (seen.has(key)) continue;
      seen.add(key);
      if (w[far]) found.push(key);
      else walk(key);
    }
  };
  walk(step);
  return found;
}

/** The other steps that can follow what this one follows: the other sides of its branch. */
export function besides(wires: Wire[], step: string): string[] {
  const before = next(wires, step, true)[0];
  return before ? next(wires, before) : [step];
}
