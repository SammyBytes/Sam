import { semanticError } from "@sam-lang/diagnostics";
import { CapabilityKind, VcsMode, VcsPublish } from "@sam-lang/spec";
import type { AgentNode, CapabilityNode, ProgramNode } from "../ast";
import type { Declarations } from "./declarations";
import { capabilityEntries, validateMcpCapability } from "./mcp/capability";

/** Checks the declared capabilities, then how each agent uses them. */
export function validateCapabilities({ capabilities, agents, servers }: Declarations): void {
  for (const capability of capabilities.values()) {
    if (capability.kind === CapabilityKind.SANDBOX) {
      semanticError(
        `SemanticError: Sandbox capability '${capability.name}' is not implemented yet.`,
      );
    }
    if (capability.kind === CapabilityKind.VCS) {
      validateVcsCapability(capability);
    }
  }

  for (const agent of agents) {
    for (const entry of capabilityEntries(agent).tools) validateMcpCapability(agent.name, entry, servers);
    const bare = capabilityEntries(agent).handles.find((name) => servers.has(name));
    if (bare) semanticError(`SemanticError: Agent '${agent.name}' must name each tool of mcp '${bare}', as '${bare}.tool'.`);
    validateAgentCapabilities(agent, capabilities);
  }
}

/** Resolves an agent's `capabilities` list against the declared instances. */
function validateAgentCapabilities(
  agent: AgentNode,
  capabilities: Map<string, CapabilityNode>,
): void {
  const kinds = new Set<string>();
  let vcs: CapabilityNode | undefined;

  { // handles only: `server.tool` entries are checked apart
    for (const name of capabilityEntries(agent).handles) {
      const capability = capabilities.get(name);
      if (capability?.kind === CapabilityKind.DOCUMENT) {
        semanticError(`SemanticError: Agent '${agent.name}' cannot use document '${name}': only 'publish' in a flow writes it.`);
      }
      if (!capability) {
        semanticError(
          `SemanticError: Agent '${agent.name}' references an undeclared capability '${name}'.`,
        );
      }
      if (kinds.has(capability.kind)) {
        semanticError(
          `SemanticError: Agent '${agent.name}' declares more than one '${capability.kind}' capability.`,
        );
      }
      kinds.add(capability.kind);
      if (capability.kind === CapabilityKind.VCS) vcs = capability;
    }
  }

  const permissions = agent.properties.find(
    (item) => item.name === "permissions",
  );
  const allowWrites =
    permissions?.value.type === "PermissionsBlock" &&
    permissions.value.value.allowWrites === true;

  if (allowWrites && vcsMode(vcs) !== VcsMode.WORKTREE) {
    semanticError(
      `SemanticError: Agent '${agent.name}' has 'allow_writes: true' but no 'vcs' capability with 'mode: worktree'. Writes need a disposable worktree.`,
    );
  }
}

/** Reads the effective `mode` of a `vcs` capability. */
function vcsMode(capability: CapabilityNode | undefined): string {
  if (!capability) return VcsMode.IN_PLACE;
  const mode = capability.properties.find(
    (property) => property.name === "mode",
  );
  return mode ? String(mode.value.value) : VcsMode.IN_PLACE;
}

/** Validates the parts of `vcs` that depend on more than one property. */
function validateVcsCapability(capability: CapabilityNode): void {
  const props = new Map(
    capability.properties.map((property) => [property.name, property]),
  );
  const mode = vcsMode(capability);
  const publish = props.has("publish")
    ? String(props.get("publish")?.value.value)
    : VcsPublish.NONE;

  if (String(props.get("provider")?.value.value) === "directory") {
    if (!props.has("share")) {
      semanticError(`SemanticError: 'provider: directory' in vcs '${capability.name}' requires 'share: run'.`);
    }
    // there is no commit to start from, and the copy is always made where temporary files go
    for (const other of ["base", "root"]) {
      if (props.has(other)) {
        semanticError(`SemanticError: '${other}' in vcs '${capability.name}' cannot be used with 'provider: directory'.`);
      }
    }
  }

  if (props.has("share")) {
    if (mode !== VcsMode.WORKTREE) {
      semanticError(`SemanticError: 'share' in vcs '${capability.name}' requires 'mode: worktree'.`);
    }
    // the shared copy is the run's result: it is always kept, and publishing it is not supported yet
    if (props.has("keep")) {
      semanticError(`SemanticError: 'keep' in vcs '${capability.name}' cannot be used with 'share: run'.`);
    }
    // the flow publishes it, with `publish`; a directory copy has no commits to publish
    if (props.has("publish") && String(props.get("provider")?.value.value) === "directory") {
      semanticError(`SemanticError: 'publish' in vcs '${capability.name}' cannot be used with 'provider: directory'.`);
    }
    // there `verify` runs once, at `publish`, so no agent's answer can be sent back
    if (props.has("publish") && props.has("verify_retries")) {
      semanticError(`SemanticError: 'verify_retries' in vcs '${capability.name}' cannot be used with 'share: run' and 'publish'.`);
    }
  }

  if (mode !== VcsMode.WORKTREE) {
    if (props.has("root")) {
      semanticError(
        `SemanticError: 'root' in vcs '${capability.name}' only applies to 'mode: worktree'.`,
      );
    }
    if (props.has("base")) {
      semanticError(
        `SemanticError: 'base' in vcs '${capability.name}' only applies to 'mode: worktree'.`,
      );
    }
    if (props.has("keep")) {
      semanticError(
        `SemanticError: 'keep' in vcs '${capability.name}' requires 'mode: worktree'.`,
      );
    }
  }

  if (props.has("verify_retries")) {
    if (!props.has("verify")) {
      semanticError(`SemanticError: 'verify_retries' in vcs '${capability.name}' requires 'verify'.`);
    }
    if (mode !== VcsMode.WORKTREE) {
      semanticError(`SemanticError: 'verify_retries' in vcs '${capability.name}' requires 'mode: worktree'.`);
    }
  }

  if (props.has("draft") && publish !== VcsPublish.PR) {
    semanticError(
      `SemanticError: 'draft' in vcs '${capability.name}' requires 'publish: pr'.`,
    );
  }

  if (props.has("labels") && publish !== VcsPublish.PR) {
    semanticError(`SemanticError: 'labels' in vcs '${capability.name}' requires 'publish: pr'.`);
  }

  // an agent publishing by itself asks nobody, so the word would promise what does not happen
  if (props.has("approve") && !(props.has("share") && publish !== VcsPublish.NONE)) {
    semanticError(`SemanticError: 'approve' in vcs '${capability.name}' requires 'share: run' and 'publish'.`);
  }

  if (publish !== VcsPublish.NONE && mode !== VcsMode.WORKTREE) {
    semanticError(
      `SemanticError: 'publish: ${publish}' in vcs '${capability.name}' requires 'mode: worktree'.`,
    );
  }
}

/** For each destination, why `publish` cannot use it; an empty text when it can. */
export function publishableCopies(program: ProgramNode): Map<string, string> {
  const capabilities = program.body.filter((node): node is CapabilityNode => node.type === "CapabilityDeclaration");
  const forges = capabilities.filter((node) => node.kind === CapabilityKind.FORGE).length;
  const problem = (node: CapabilityNode): string => {
    const value = (name: string) => node.properties.find((property) => property.name === name)?.value.value;
    if (value("share") === undefined) return "has no 'share: run'";
    const publish = String(value("publish") ?? VcsPublish.NONE);
    if (publish === VcsPublish.NONE) return "has no 'publish'";
    if (publish === VcsPublish.PR && forges !== 1) return "opens a pull request and needs exactly one forge";
    return "";
  };
  return new Map(
    capabilities
      .filter((node) => node.kind === CapabilityKind.VCS || node.kind === CapabilityKind.DOCUMENT)
      .map((node) => [node.name, node.kind === CapabilityKind.DOCUMENT ? "" : problem(node)]),
  );
}
