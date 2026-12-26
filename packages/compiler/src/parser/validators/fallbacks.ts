import { semanticError } from "@sam-lang/diagnostics";
import { AgentRunner } from "@sam-lang/spec";
import type { AgentNode, AgentPermissions } from "../ast";
import { capabilityEntries } from "./mcp/capability";

const prop = (agent: AgentNode, name: string) => agent.properties.find((item) => item.name === name)?.value;
const text = (agent: AgentNode, name: string): string | undefined => {
  const value = prop(agent, name);
  return value === undefined ? undefined : JSON.stringify([value.type, value.value]);
};
const list = (value: unknown): string[] => String(value ?? "").split(",").map((item) => item.trim()).filter(Boolean);
const within = (some: string[], all: string[]): boolean => some.every((item) => all.includes(item));

function permissionsOf(agent: AgentNode): AgentPermissions {
  const value = prop(agent, "permissions");
  return value?.type === "PermissionsBlock" ? value.value : {};
}

/** Why `next` may do something `agent` may not; nothing when it may not. */
function widens(agent: AgentNode, next: AgentNode): string | undefined {
  const runner = prop(agent, "runner")?.value;
  const nextRunner = prop(next, "runner")?.value;
  if (runner === undefined) return nextRunner === undefined ? undefined : "it runs on this computer and the other only answers over HTTP";
  if (nextRunner === undefined) return undefined;
  if (nextRunner === AgentRunner.OPENCODE && runner !== AgentRunner.OPENCODE) return "Sam cannot hold 'opencode' to any permission";
  if (text(agent, "workspace") !== text(next, "workspace")) return "it works on another workspace";
  const held = capabilityEntries(agent);
  const taken = capabilityEntries(next);
  if (held.handles.join() !== taken.handles.join()) return "it declares other capabilities";
  if (!within(taken.tools, held.tools)) return "it may use more MCP tools";
  const own = permissionsOf(agent);
  const theirs = permissionsOf(next);
  if (theirs.allowCommands && !own.allowCommands) return "it may run commands";
  if (theirs.allowWeb && !own.allowWeb) return "it may reach the web";
  if (runner === AgentRunner.OPENCODE) return undefined;

  if (theirs.allowWrites && !own.allowWrites) return "it may change files";
  if (theirs.allowWrites && !within(list(theirs.allowPaths), list(own.allowPaths))) return "its 'allow_paths' go further";
  if (prop(next, "permission_mode")?.value === "bypassPermissions" && prop(agent, "permission_mode")?.value !== "bypassPermissions") return "it bypasses permissions";
  if (!within(list(prop(next, "allowed_tools")?.value), list(prop(agent, "allowed_tools")?.value))) return "it is allowed more tools";
  if (nextRunner === AgentRunner.CLAUDE && !within(list(prop(agent, "disallowed_tools")?.value), list(prop(next, "disallowed_tools")?.value))) return "it does not forbid the same tools";
  return undefined;
}

/**
 * Checks every `fallback`: it exists, has a limit of its own, leads to an end, and gets no more freedom than the agent it
 * stands in for.
 */
export function validateFallbacks(agents: AgentNode[]): void {
  const byName = new Map(agents.map((agent) => [agent.name, agent]));
  for (const agent of agents) {
    const chain = [agent.name];
    for (let at = agent; prop(at, "fallback") !== undefined; ) {
      const name = String(prop(at, "fallback")!.value);
      const next = byName.get(name);
      if (!next) semanticError(`SemanticError: Agent '${at.name}' falls back to '${name}', which is not a declared agent.`);
      if (chain.includes(name)) semanticError(`SemanticError: Fallbacks go in a circle (${[...chain, name].join(" -> ")}). A chain has to end.`);
      if (prop(next, "token_limit") === undefined) semanticError(`SemanticError: '${name}' stands in for '${at.name}', so it needs its own 'token_limit'.`);
      const why = widens(at, next);
      if (why) semanticError(`SemanticError: '${name}' cannot stand in for '${at.name}': ${why}. A fallback never gets more freedom than the agent it replaces.`);
      chain.push(name);
      at = next;
    }
  }
}
