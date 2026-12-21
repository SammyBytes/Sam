// Which card a line of the source belongs to, so a problem can take the person to it.

import type { Plan, Step } from "./plan";
import { blocks } from "./source";

function* walk(steps: Step[]): Generator<Step> {
  for (const step of steps) {
    yield step;
    if (step.kind === "branch") yield* walk([...step.then, ...step.else]);
    else if (step.kind === "loop" || step.kind === "for") yield* walk(step.body);
  }
}

/** A step's id ends in `:line:column` of where it is written. */
const lineOf = (id: string): number => Number(id.split(":").at(-2));

/**
 * The card for something at `line` of the source: the step written on that line, else the first step
 * that calls the agent (or uses the provider or schema) whose block contains the line. `null` when none.
 */
export function cardAt(source: string, plan: Plan, line: number): string | null {
  const steps = [...walk(plan.steps)];
  const written = steps.find((step) => lineOf(step.id) === line);
  if (written) return written.id;
  const block = blocks(source).find((b) => b.startLine <= line && line <= b.endLine);
  if (!block) return null;
  const uses = (step: Step) =>
    step.kind === "agent" && (block.kind === "agent" ? step.agent === block.name : block.kind === "provider" ? step.provider === block.name : step.schema === block.name);
  return steps.find(uses)?.id ?? null;
}
