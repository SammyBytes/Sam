// Which environment variables a flow reads, so the person is told before a run fails on a missing one.

import type { Plan, Step } from "./plan";

/** The source without `//` comments (a `//` inside a string, like a URL, stays). */
function withoutComments(source: string): string {
  let out = "";
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (quote) {
      out += c;
      if (c === "\\") out += source[++i] ?? "";
      else if (c === quote) quote = null;
    } else if (c === '"' || c === "`") {
      quote = c;
      out += c;
    } else if (c === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      out += "\n";
    } else {
      out += c;
    }
  }
  return out;
}

/** The `env("NAME")` names inside each `provider` and `agent` block, by block name. */
function envByBlock(source: string): { provider: Map<string, string[]>; agent: Map<string, string[]> } {
  const text = withoutComments(source);
  const found = { provider: new Map<string, string[]>(), agent: new Map<string, string[]>() };
  for (const head of text.matchAll(/\b(provider|agent)\s+([A-Za-z_]\w*)\s*\{/g)) {
    let depth = 1;
    let i = head.index + head[0].length;
    const start = i;
    while (i < text.length && depth > 0) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    const names = [...text.slice(start, i).matchAll(/\benv\(\s*"([^"]+)"\s*\)/g)].map((m) => m[1]!);
    found[head[1] as "provider" | "agent"].set(head[2]!, names);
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
