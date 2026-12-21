// The static plan of a flow, as printed by `sam plan --json --full`.

export type AgentStep = {
  kind: "agent";
  id: string;
  agent: string;
  variant: "safe" | "unsafe";
  schema?: string;
  runner?: string;
  provider?: string;
  model?: string;
};
export type CheckStep = { kind: "check"; id: string; name: string; command?: string };
export type BranchStep = { kind: "branch"; id: string; condition: string; then: Step[]; else: Step[] };
export type LoopStep = { kind: "loop"; id: string; maxRounds: string; body: Step[] };
export type ForStep = {
  kind: "for";
  id: string;
  iterator: string;
  iterable: string;
  parallel: boolean;
  body: Step[];
};
export type Step = AgentStep | CheckStep | BranchStep | LoopStep | ForStep;

export type Plan = { flow: string; agents: number; checks: number; steps: Step[] };

type Obj = Record<string, unknown>;

const fail = (what: string): never => {
  throw new Error(`Unexpected plan from sam: ${what}`);
};
const obj = (value: unknown, where: string): Obj =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Obj) : fail(where);
const str = (o: Obj, key: string): string =>
  typeof o[key] === "string" ? (o[key] as string) : fail(`"${key}" must be text`);
const optStr = (o: Obj, key: string): string | undefined =>
  o[key] === undefined ? undefined : str(o, key);
const num = (o: Obj, key: string): number =>
  typeof o[key] === "number" ? (o[key] as number) : fail(`"${key}" must be a number`);
const list = (o: Obj, key: string): unknown[] =>
  Array.isArray(o[key]) ? (o[key] as unknown[]) : fail(`"${key}" must be a list`);

const steps = (o: Obj, key: string): Step[] => list(o, key).map(parseStep);

function parseStep(value: unknown): Step {
  const o = obj(value, "a step must be an object");
  const id = str(o, "id");
  switch (str(o, "kind")) {
    case "agent":
      return {
        kind: "agent", id, agent: str(o, "agent"),
        variant: str(o, "variant") === "unsafe" ? "unsafe" : "safe",
        schema: optStr(o, "schema"), runner: optStr(o, "runner"),
        provider: optStr(o, "provider"), model: optStr(o, "model"),
      };
    case "check":
      return { kind: "check", id, name: str(o, "name"), command: optStr(o, "command") };
    case "branch":
      return { kind: "branch", id, condition: str(o, "condition"), then: steps(o, "then"), else: steps(o, "else") };
    case "loop":
      return { kind: "loop", id, maxRounds: str(o, "maxRounds"), body: steps(o, "body") };
    case "for":
      return {
        kind: "for", id, iterator: str(o, "iterator"), iterable: str(o, "iterable"),
        parallel: o.parallel === true, body: steps(o, "body"),
      };
    default:
      return fail(`unknown step kind "${String(o.kind)}"`);
  }
}

/** Validates the JSON printed by `sam plan --json --full`. Throws a readable error otherwise. */
export function parsePlan(json: unknown): Plan {
  const o = obj(json, "the plan must be an object");
  return { flow: str(o, "flow"), agents: num(o, "agents"), checks: num(o, "checks"), steps: steps(o, "steps") };
}

/** Flow names from sam's "Ambiguous entry point" error, or `[]` for any other error. */
export function flowsFromAmbiguity(message: string): string[] {
  const match = message.match(/multiple public flows \(([^)]+)\)/);
  return match ? match[1]!.split(",").map((name) => name.trim()) : [];
}

/** The step with this id, wherever it is nested. */
export function findStep(plan: Plan, id: string): Step | null {
  const search = (list: Step[]): Step | null => {
    for (const step of list) {
      if (step.id === id) return step;
      const inner = step.kind === "branch" ? search([...step.then, ...step.else]) : step.kind === "loop" || step.kind === "for" ? search(step.body) : null;
      if (inner) return inner;
    }
    return null;
  };
  return search(plan.steps);
}

/** How many cards of the plan call this agent: changing the agent changes all of them. */
export function countAgentUses(plan: Plan, agent: string): number {
  const count = (list: Step[]): number =>
    list.reduce((n, step) => {
      if (step.kind === "agent") return n + (step.agent === agent ? 1 : 0);
      if (step.kind === "branch") return n + count(step.then) + count(step.else);
      if (step.kind === "loop" || step.kind === "for") return n + count(step.body);
      return n;
    }, 0);
  return count(plan.steps);
}
