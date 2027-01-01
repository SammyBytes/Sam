import type { ApiNode, FlowNode, ProgramNode, StoreNode } from "@sam-lang/compiler";
import { describeMcp } from "./mcp";
import { needsOf } from "./needs";
import type { PlanStore, PlanApi, PlanStep, PlanReport } from "./steps";
import { type PlanContext, walkStatements } from "./walk";

export type * from "./steps";

/**
 * Builds the static call graph of a flow.
 *
 * @remarks
 * Both sides of every conditional are walked. Loops and `for` bodies are
 * walked once, so the plan describes the cycle instead of repeating identical
 * calls `max_rounds` times. Statements without agent or check calls are
 * omitted, except for the conditions and bounds that explain the calls that
 * remain.
 *
 * @param program - Parsed program, used to resolve agent and check declarations.
 * @param flow - Entry flow selected by the caller.
 * @param options - `full` keeps control-flow nodes that contain no calls, so
 *   every node that `sam run --events` can mark has an id in the plan.
 * @returns A deterministic tree of planned calls.
 */
export function planFlow(
  program: ProgramNode,
  flow: FlowNode,
  options: { full?: boolean } = {},
): PlanReport {
  const context: PlanContext = {
    flow: flow.name,
    full: options.full === true,
    agents: new Map(),
    checks: new Map(),
  };

  for (const node of program.body) {
    if (node.type === "AgentDeclaration") context.agents.set(node.name, node);
    if (node.type === "CheckDeclaration") context.checks.set(node.name, node);
  }

  const steps = walkStatements(flow.body, context);
  const apis = program.body.filter((node) => node.type === "ApiDeclaration").map(describeApi);
  const mcp = program.body.filter((node) => node.type === "McpDeclaration").map(describeMcp);
  const stores = program.body.filter((node) => node.type === "StoreDeclaration").map(describeStore);
  const needs = needsOf(program, flow);
  return {
    flow: flow.name,
    ...(stores.length > 0 ? { stores } : {}),
    ...(apis.length > 0 ? { apis } : {}),
    ...(mcp.length > 0 ? { mcp } : {}),
    ...(needs.length > 0 ? { needs } : {}),
    agents: countKind(steps, "agent"),
    checks: countKind(steps, "check"),
    steps,
  };
}

function describeApi(api: ApiNode): PlanApi {
  const base = api.baseUrl.type === "EnvLiteral" ? `env(${api.baseUrl.value})` : api.baseUrl.value.replace(/\/$/, "");
  return {
    name: api.name,
    method: api.method,
    destination: `${base}${api.path}`,
    ...(api.token?.type === "EnvLiteral" ? { credential: api.token.value } : {}),
  };
}

function describeStore({ name, provider, path, keep }: StoreNode): PlanStore {
  return { name, provider, ...(provider === "sqlite" ? { path: path ?? `.sam/store/${name}.db`, keep } : {}) };
}

function countKind(steps: readonly PlanStep[], kind: "agent" | "check"): number {
  let total = 0;
  for (const step of steps) {
    if (step.kind === kind) total++;
    if (step.kind === "branch") {
      total += countKind(step.then, kind) + countKind(step.else, kind);
    }
    if (step.kind === "loop" || step.kind === "for") {
      total += countKind(step.body, kind);
    }
  }
  return total;
}
