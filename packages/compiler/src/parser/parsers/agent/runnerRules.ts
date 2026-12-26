/** What an agent's runner can guarantee; see `RUNNER_PROFILES`. */

import { CLAUDE_COMMAND_TOOLS, CLAUDE_NEVER_TOOLS, CLAUDE_WEB_TOOLS, RUNNER_PROFILES, type AgentRunnerKind } from "@sam-lang/spec";
import { deniesByDefault, type AgentPermissions, type AgentPropertyNode, type SamEdition } from "../../ast";
import type { Token } from "../../../lexer/tokens";
import { failAgent } from "./fail";

function runnerOf(properties: AgentPropertyNode[]): AgentRunnerKind | undefined {
  const runner = properties.find((prop) => prop.name === "runner");
  const name = runner ? String(runner.value.value) : undefined;
  return name !== undefined && name in RUNNER_PROFILES ? (name as AgentRunnerKind) : undefined;
}

/** Holds an agent to what its runner can guarantee; see `RUNNER_PROFILES`. */
export function validateRunnerGuarantees(
  agentToken: Token,
  properties: AgentPropertyNode[],
  edition: SamEdition,
): void {
  const runner = runnerOf(properties);
  if (!runner) return;
  const profile = RUNNER_PROFILES[runner];

  for (const prop of properties) {
    if (profile.refused.includes(prop.name)) {
      failAgent(agentToken, `'${prop.name}' is not supported by runner '${runner}'. Remove it, or use a 'provider' for HTTP models.`);
    }
  }
  if (!profile.properties.includes("permissions")) return;

  const permissions = readPermissions(properties);
  const permissionMode = properties.find(
    (prop) => prop.name === "permission_mode",
  );
  const mode = permissionMode
    ? String(permissionMode.value.value)
    : undefined;

  if (mode && !profile.permissionModes.includes(mode)) {
    failAgent(agentToken, `runner '${runner}' does not have permission_mode '${mode}'. Expected one of: ${profile.permissionModes.join(", ")}.`);
  }

  if (mode && profile.writeModes.includes(mode) && !permissions.allowWrites) {
    failAgent(agentToken, `permission_mode '${mode}' can write to the workspace. Add 'permissions { allow_writes: true }' to acknowledge it, or use 'permission_mode: "plan"'.`);
  }

  if (permissions.allowWrites) {
    if (!permissions.allowPaths || splitCommaList(permissions.allowPaths).length === 0) {
      failAgent(agentToken, `'allow_writes: true' needs 'allow_paths' with at least one glob, for example 'allow_paths: "src/**, tests/**"'.`);
    }
    if (!mode) {
      failAgent(agentToken, `'allow_writes: true' needs an explicit write-capable 'permission_mode', for example 'permission_mode: "acceptEdits"'.`);
    }
  } else if (permissions.allowPaths !== undefined) {
    failAgent(agentToken, `'allow_paths' is only meaningful with 'allow_writes: true'.`);
  }

  // a command writes wherever it likes, so it cannot go with a read-only agent
  if (permissions.allowCommands && !permissions.allowWrites) {
    failAgent(agentToken, `'allow_commands: true' needs 'allow_writes: true': a command can write.`);
  }
  // before 2027 an agent had commands and the web without saying so
  if (deniesByDefault(edition)) refuseUngrantedTools(agentToken, properties, permissions);

  // only Claude Code can be told how to sign in; the others use their own session
  if (permissions.auth !== undefined && !profile.properties.includes("bare")) {
    failAgent(agentToken, `'permissions { auth }' is not supported by runner '${runner}'.`);
  }

  const model = properties.find((prop) => prop.name === "model");
  if (model?.value.type === "StringLiteral" && permissions.allowedModels) {
    const allowed = splitCommaList(permissions.allowedModels);
    if (!allowed.includes(model.value.value)) {
      failAgent(agentToken, `model '${model.value.value}' is not in allowed_models (${allowed.join(", ")}).`);
    }
  }

  const bare = properties.find((prop) => prop.name === "bare");
  if (
    bare?.value.type === "BooleanLiteral" &&
    bare.value.value === true &&
    permissions.auth !== "api_key"
  ) {
    failAgent(agentToken, `'bare: true' needs API-key authentication. Add 'permissions { auth: "api_key" }'.`);
  }
}

/** `allowed_tools` cannot quietly grant what `permissions` denies. */
function refuseUngrantedTools(agentToken: Token, properties: AgentPropertyNode[], permissions: AgentPermissions): void {
  const listed = properties.find((prop) => prop.name === "allowed_tools")?.value;
  if (listed?.type !== "StringLiteral") return;

  for (const entry of splitCommaList(listed.value)) {
    // `Bash(git *)` is still Bash
    const tool = entry.split("(")[0]!.trim();
    if (CLAUDE_NEVER_TOOLS.includes(tool)) {
      failAgent(agentToken, `'allowed_tools' names '${tool}', which reaches beyond the run: Sam never gives it.`);
    }
    if (CLAUDE_COMMAND_TOOLS.includes(tool) && !permissions.allowCommands) {
      failAgent(agentToken, `'allowed_tools' names '${tool}', which needs 'permissions { allow_commands: true }'.`);
    }
    if (CLAUDE_WEB_TOOLS.includes(tool) && !permissions.allowWeb) {
      failAgent(agentToken, `'allowed_tools' names '${tool}', which needs 'permissions { allow_web: true }'.`);
    }
  }
}

/** Reads the `permissions` block, defaulting to deny-writes/no-auth. */
function readPermissions(
  properties: AgentPropertyNode[],
): AgentPermissions {
  const prop = properties.find((candidate) => candidate.name === "permissions");
  return prop?.value.type === "PermissionsBlock" ? prop.value.value : {};
}

/** Splits a comma-separated list, trimming and dropping empty entries. */
function splitCommaList(value: string): string[] {
  return value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/** Properties some runner acts on, and only there. */
const RUNNER_SPECIFIC = new Set(Object.values(RUNNER_PROFILES).flatMap((profile) => profile.properties));

/** Rejects them on agents whose runner does not, and on HTTP agents. */
export function validateRunnerSpecificProperties(
  agentToken: Token,
  properties: AgentPropertyNode[],
): void {
  const runner = runnerOf(properties);
  const own = runner ? RUNNER_PROFILES[runner].properties : [];

  for (const prop of properties) {
    if (RUNNER_SPECIFIC.has(prop.name) && !own.includes(prop.name)) {
      const who = Object.entries(RUNNER_PROFILES).filter(([, profile]) => profile.properties.includes(prop.name)).map(([name]) => `'${name}'`);
      failAgent(agentToken, `'${prop.name}' is only supported by runner ${who.join(" or ")}.`);
    }
  }
}
