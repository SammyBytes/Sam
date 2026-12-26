import { semanticError } from "@sam-lang/diagnostics";
import { AgentRunner } from "@sam-lang/spec";
import type { AgentNode } from "../../ast";
import { capabilityEntries } from "./capability";

/**
 * Only `claude` can be held to a list of MCP tools, so an agent with one, and whoever stands in for it, must be claude.
 * Runs after `validateFallbacks`, which guarantees every chain exists and ends.
 */
export function validateMcpRunners(agents: AgentNode[]): void {
  const byName = new Map(agents.map((agent) => [agent.name, agent]));
  for (const agent of agents) {
    if (capabilityEntries(agent).tools.length === 0) continue;
    for (let at: AgentNode | undefined = agent; at; at = fallbackOf(at, byName)) {
      requireClaude(at, agent.name);
    }
  }
}

function fallbackOf(agent: AgentNode, byName: ReadonlyMap<string, AgentNode>): AgentNode | undefined {
  const name = agent.properties.find((item) => item.name === "fallback")?.value.value;
  return name === undefined ? undefined : byName.get(String(name));
}

function requireClaude(agent: AgentNode, owner: string): void {
  const runner = agent.properties.find((item) => item.name === "runner")?.value.value;
  if (runner === AgentRunner.CLAUDE) return;
  const role = agent.name === owner ? "uses MCP tools" : `stands in for '${owner}', which uses MCP tools`;
  semanticError(`SemanticError: Agent '${agent.name}' ${role}, so it needs 'runner: claude'.`);
}
