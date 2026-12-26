import { semanticError } from "@sam-lang/diagnostics";
import { CapabilityKind, VcsMode, VcsPublish } from "@sam-lang/spec";
import type { AgentNode, CapabilityNode } from "../ast";
import type { Declarations } from "./declarations";

/** Checks the declared capabilities, then how each agent uses them. */
export function validateCapabilities({ capabilities, agents }: Declarations): void {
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
    validateAgentCapabilities(agent, capabilities);
  }
}

/** Resolves an agent's `capabilities` list against the declared instances. */
function validateAgentCapabilities(
  agent: AgentNode,
  capabilities: Map<string, CapabilityNode>,
): void {
  const prop = agent.properties.find((item) => item.name === "capabilities");
  const kinds = new Set<string>();
  let vcs: CapabilityNode | undefined;

  if (prop?.value.type === "CapabilityList") {
    for (const name of prop.value.value) {
      const capability = capabilities.get(name);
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
    for (const other of ["keep", "publish"]) {
      if (props.has(other)) {
        semanticError(`SemanticError: '${other}' in vcs '${capability.name}' cannot be used with 'share: run'.`);
      }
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

  if (publish !== VcsPublish.NONE && mode !== VcsMode.WORKTREE) {
    semanticError(
      `SemanticError: 'publish: ${publish}' in vcs '${capability.name}' requires 'mode: worktree'.`,
    );
  }
}
