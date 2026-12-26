import { semanticError } from "@sam-lang/diagnostics";
import type { AgentNode, McpNode } from "../../ast";

/** A `server.tool` entry names a listed tool that changes nothing. */
export function validateMcpCapability(agent: string, entry: string, servers: ReadonlyMap<string, McpNode>): void {
  const [server = "", name] = entry.split(".");
  const fail = (reason: string): never => semanticError(`SemanticError: Agent '${agent}' cannot use '${entry}': ${reason}`);
  const declared = servers.get(server) ?? fail(`'${server}' is not a declared mcp server.`);
  const tool = declared.tools.find((item) => item.name === name) ?? fail(`mcp '${server}' does not list the tool '${name}'.`);
  if (tool.mutates) fail("a 'mut' tool cannot be given to an agent: nothing can confirm it while the agent runs.");
}

/** An agent's `capabilities`, split into handles (`vcs`, `forge`) and `server.tool` entries. */
export function capabilityEntries(agent: AgentNode): { handles: string[]; tools: string[] } {
  const value = agent.properties.find((item) => item.name === "capabilities")?.value;
  const names = value?.type === "CapabilityList" ? value.value : [];
  return {
    handles: names.filter((name) => !name.includes(".")),
    tools: names.filter((name) => name.includes(".")),
  };
}
