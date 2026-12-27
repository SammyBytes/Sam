// In a real run only agents, checks and questions say they ran. The rest is told from where they sit.

import { after } from "./graph";
import { type Flow, type Link, type Step } from "./types";

const speaks = (s: Step) => s.kind === "agent" || s.kind === "check" || s.kind === "approve" || s.kind === "api";

export function passed(flow: Flow, ran: ReadonlySet<string>, finished: boolean): { steps: string[]; wires: string[] } {
  const from = (id: string) => [id, ...after(flow, id)];
  const leadsToRan = (id: string) => from(id).some((other) => ran.has(other));
  const quiet = (id: string) => !from(id).some((other) => speaks(flow.steps[other]!));

  /** The ways out that were taken: all of them, except from a decision. */
  const ways = (step: Step): Link[] => {
    const out = flow.links.filter((l) => l.from === step.id);
    if (step.kind !== "if") return out;
    const taken = out.filter((l) => leadsToRan(l.to));
    if (taken.length) return taken;
    // neither way said anything: it was the silent one, if only one of the two is
    const silent = out.filter((l) => quiet(l.to));
    return finished && out.length === 2 && silent.length === 1 ? silent : [];
  };
  const reached = (id: string) => (speaks(flow.steps[id]!) ? ran.has(id) : finished || leadsToRan(id));

  const steps = new Set(["start"]);
  const wires: string[] = [];
  for (const id of steps) {
    for (const link of ways(flow.steps[id]!).filter((l) => reached(l.to))) {
      wires.push(`${link.from}:${link.out}`);
      steps.add(link.to);
    }
  }
  return { steps: [...steps], wires };
}
