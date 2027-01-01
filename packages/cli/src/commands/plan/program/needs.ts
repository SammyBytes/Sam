/** What has to be set before a flow can run. Variables are named, never read. */

import type { AgentNode, FlowNode, ProgramNode } from "@sam-lang/compiler";

export type NeedField =
  | "model"
  | "workspace"
  | "instructions"
  | "fallback_model"
  | "tools"
  | "base_url"
  | "api_key"
  | "token"
  | "server_env"
  | "encryption_key"
  | "sign_in";

export interface PlanNeed {
  /** The variable's name. Its value is never looked at. */
  env: string;
  field: NeedField;
  /** The declaration that reads it. */
  of: { kind: "agent" | "provider" | "api" | "mcp" | "store"; name: string };
  /** The agents of the flow that depend on it; empty for an `api`, `mcp` or `store` call of the flow itself. */
  agents: string[];
  /** Without it the run fails or does something else than declared. */
  required: boolean;
  /** A key or token: hide it while it is typed. */
  secret: boolean;
}

type Node = { type?: string; [key: string]: any };

const AGENT_FIELDS: Record<string, NeedField> = {
  model: "model",
  workspace: "workspace",
  system_prompt: "instructions",
  fallback_model: "fallback_model",
  allowed_tools: "tools",
  disallowed_tools: "tools",
};
const SECRET = new Set<NeedField>(["api_key", "token", "server_env", "encryption_key", "sign_in"]);

/** Every node under `value`, whatever holds it. */
function* nodes(value: unknown): Generator<Node> {
  if (value === null || typeof value !== "object") return;
  if (!Array.isArray(value) && typeof (value as Node).type === "string") yield value as Node;
  for (const child of Object.values(value)) yield* nodes(child);
}

/**
 * Lists the variables an entry flow depends on, following the flows it calls.
 *
 * @remarks
 * What is required follows what the runtime does: a local agent with no model
 * uses the runner's own, while an HTTP provider cannot be asked without one.
 */
export function needsOf(program: ProgramNode, flow: FlowNode): PlanNeed[] {
  const named = new Map<string, Node>();
  for (const node of program.body as Node[]) if (typeof node.name === "string") named.set(`${node.type}:${node.name}`, node);
  const find = (type: string, name: string): Node | undefined => named.get(`${type}:${name}`);

  const needs = new Map<string, PlanNeed>();
  const add = (env: string, field: NeedField, of: PlanNeed["of"], required: boolean, agent?: string) => {
    const key = `${of.kind}:${of.name}:${field}:${env}`;
    const known = needs.get(key) ?? { env, field, of, agents: [], required, secret: SECRET.has(field) };
    known.required ||= required;
    if (agent !== undefined && !known.agents.includes(agent)) known.agents.push(agent);
    needs.set(key, known);
  };
  const envOf = (value: Node | undefined): string | undefined => (value?.type === "EnvLiteral" ? String(value.value) : undefined);
  const property = (declared: Node, name: string): Node | undefined => declared.properties?.find((p: Node) => p.name === name)?.value;

  const api = (name: string) => {
    const declared = find("ApiDeclaration", name);
    const of = { kind: "api" as const, name };
    const base = envOf(declared?.baseUrl);
    const token = envOf(declared?.token);
    if (base) add(base, "base_url", of, true);
    if (token) add(token, "token", of, true);
  };
  const server = (name: string, agent?: string) => {
    const declared = find("McpDeclaration", name);
    const of = { kind: "mcp" as const, name };
    if (declared?.token) add(declared.token, "token", of, true, agent);
    for (const env of declared?.env ?? []) add(env, "server_env", of, true, agent);
  };
  const sensitive = (schema: string, seen = new Set<string>()): boolean => {
    const declared = find("SchemaDeclaration", schema);
    if (!declared || seen.has(schema)) return false;
    seen.add(schema);
    const inside = [...nodes(declared.fields), ...declared.fields];
    return inside.some((item: Node) => item.sensitive === true || Object.values(item).some((v) => typeof v === "string" && sensitive(v, seen)));
  };
  const store = (name: string) => {
    const declared = find("StoreDeclaration", name);
    // memory never reaches a disk, so nothing is encrypted
    if (declared?.keyEnv) add(declared.keyEnv, "encryption_key", { kind: "store", name }, declared.provider !== "memory" && sensitive(declared.schema));
  };

  const agents = new Set<string>();
  const agent = (name: string) => {
    const declared = find("AgentDeclaration", name) as (AgentNode & Node) | undefined;
    if (!declared || agents.has(name)) return;
    agents.add(name);
    const of = { kind: "agent" as const, name };
    const providerName = property(declared, "provider")?.value as string | undefined;
    const permissions = property(declared, "permissions")?.value as { auth?: string } | undefined;

    for (const [key, field] of Object.entries(AGENT_FIELDS)) {
      const env = envOf(property(declared, key));
      // without a folder the agent would work wherever Sam was started
      if (env) add(env, field, of, field === "workspace" || (field === "model" && providerName !== undefined), name);
    }
    if (providerName !== undefined) {
      const provider = find("ProviderDeclaration", providerName);
      for (const key of ["base_url", "api_key"] as const) {
        const env = envOf(property(provider ?? {}, key));
        if (env) add(env, key, { kind: "provider", name: providerName }, true, name);
      }
    }
    // Claude Code reads this one itself: no `env()` in the program names it
    if (property(declared, "runner")?.value === "claude" && (permissions?.auth === "api_key" || property(declared, "bare")?.value === true)) {
      add("ANTHROPIC_API_KEY", "sign_in", of, true, name);
    }
    for (const capability of (property(declared, "capabilities")?.value as string[] | undefined) ?? []) {
      if (capability.includes(".")) server(capability.split(".")[0]!, name);
    }
    const fallback = property(declared, "fallback")?.value;
    if (typeof fallback === "string") agent(fallback);
  };

  const flows = new Set<string>();
  const walk = (entered: Node) => {
    if (flows.has(entered.name)) return;
    flows.add(entered.name);
    for (const node of nodes(entered.body)) {
      if (node.type === "UseExpression") {
        agent(node.agentName);
        for (const { store: name } of node.reads ?? []) store(name);
      }
      if (node.type === "ApiCallExpression") api(node.apiName);
      if (node.type === "McpCallExpression") server(node.server);
      if (node.type === "StoreCallExpression") store(node.store);
      if (node.type === "CallExpression") {
        const called = find("FlowDeclaration", node.callee?.name);
        if (called) walk(called);
      }
    }
  };
  walk(flow as unknown as Node);
  return [...needs.values()];
}
