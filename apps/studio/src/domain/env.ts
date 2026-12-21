// Which environment variables a flow reads, so the person is told before a run fails on a missing one.

import type { Plan, Step } from "./plan";
import { blocks } from "./source";

/** The `env("NAME")` names inside each `provider` and `agent` block, by block name. */
function envByBlock(source: string): { provider: Map<string, string[]>; agent: Map<string, string[]> } {
  const found = { provider: new Map<string, string[]>(), agent: new Map<string, string[]>() };
  for (const block of blocks(source)) {
    if (block.kind === "schema") continue;
    found[block.kind].set(block.name, [...block.body.matchAll(/\benv\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]!));
  }
  return found;
}

function* agentSteps(steps: Step[]): Generator<{ agent: string; provider?: string }> {
  for (const step of steps) {
    if (step.kind === "agent") yield step;
    else if (step.kind === "branch") yield* agentSteps([...step.then, ...step.else]);
    else if (step.kind === "loop" || step.kind === "for") yield* agentSteps(step.body);
  }
}

/** The variables read by the agents (and their providers) the flow can call, in order of first use, without repeats. */
export function envNeeds(source: string, plan: Plan): string[] {
  const blocks = envByBlock(source);
  const names = new Set<string>();
  for (const step of agentSteps(plan.steps)) {
    for (const name of blocks.provider.get(step.provider ?? "") ?? []) names.add(name);
    for (const name of blocks.agent.get(step.agent) ?? []) names.add(name);
  }
  return [...names];
}
