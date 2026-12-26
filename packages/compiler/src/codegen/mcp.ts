import { semanticError } from "@sam-lang/diagnostics";
import type { AgentNode } from "../parser/ast";

/** Agents cannot use MCP tools yet: the filter that would hold them to their list does not exist. */
export function refuseMcpAgent(agent: AgentNode): void {
  const value = agent.properties.find((property) => property.name === "capabilities")?.value;
  const tool = value?.type === "CapabilityList" ? value.value.find((name) => name.includes(".")) : undefined;
  if (tool) semanticError(`Agents cannot use MCP tools yet: '${agent.name}' cannot be compiled or run with '${tool}'. A flow can call it.`);
}
