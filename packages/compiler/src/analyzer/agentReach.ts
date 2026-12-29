/**
 * What an agent can do beyond answering. Two questions with different doubts:
 * a warning needs what the agent is declared to do, while starting a flow on
 * an untrusted event needs what it certainly cannot do.
 */
import type { AgentNode } from "../parser/ast";

/** Declared to write the workspace, or given a tool that reaches out (`lint/rule-of-two`). */
export function declaredToAct(agent: AgentNode): boolean {
  // commands need writes, so `allowsWrites` covers them
  return allowsWrites(agent) || reachesWeb(agent);
}

/**
 * Only what is certainly read-only: the mock runner, an HTTP provider, or a
 * runner told `permission_mode: "plan"`, without capabilities or writing
 * tools. A runner left to its own settings, such as `opencode`, may write.
 */
export function isCertainlyReadOnly(agent: AgentNode): boolean {
  if (allowsWrites(agent) || reachesWeb(agent) || agent.properties.some((property) => property.name === "capabilities")) return false;
  if (/\b(Bash|Edit|Write)\b/.test(textOf(agent, "allowed_tools"))) return false;

  const runner = textOf(agent, "runner");
  return runner === "" || runner === "mock" || textOf(agent, "permission_mode") === "plan";
}

function allowsWrites(agent: AgentNode): boolean {
  return agent.properties.some(({ value }) => value.type === "PermissionsBlock" && value.value.allowWrites === true);
}

function reachesWeb(agent: AgentNode): boolean {
  return agent.properties.some(({ value }) => value.type === "PermissionsBlock" && value.value.allowWeb === true);
}

/** A property written as a string or a name; empty when absent or anything else. */
function textOf(agent: AgentNode, name: string): string {
  const value = agent.properties.find((property) => property.name === name)?.value;
  return value?.type === "StringLiteral" || value?.type === "Identifier" ? value.value : "";
}

/** May start a shell: granted it, or a runner of an edition that leaves it to the machine's settings. */
export function mayRunCommands(agent: AgentNode, denyByDefault: boolean): boolean {
  if (agent.properties.some(({ value }) => value.type === "PermissionsBlock" && value.value.allowCommands === true)) return true;
  if (/\bBash\b/.test(textOf(agent, "allowed_tools"))) return true;
  const runner = textOf(agent, "runner");
  return !denyByDefault && runner !== "" && runner !== "mock" && textOf(agent, "permission_mode") !== "plan";
}
