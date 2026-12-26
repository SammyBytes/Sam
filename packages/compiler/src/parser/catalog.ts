import {
  AgentRunner,
  CapabilityKind,
  CLAUDE_PERMISSION_MODES,
  ForgeAuth,
  ForgeProvider,
  ProviderProtocol,
  SandboxProvider,
  DocumentProvider,
  VcsKeep,
  VcsShare,
  VcsMode,
  VcsProvider,
  VcsPublish,
} from "@sam-lang/spec";
import {
  AGENT_PROPERTIES,
  PERMISSION_AUTH_VALUES,
  PERMISSION_PROPERTIES,
  REASONING_EFFORT_VALUES,
} from "./parsers/agent";
import { CHECK_PROPERTIES } from "./parsers/parseCheck";
import { CAPABILITY_PROPERTY_NAMES } from "./parsers/capability";
import { PROVIDER_PROPERTIES } from "./parsers/parseProvider";

/**
 * Editor-facing catalog of declaration and property names.
 *
 * @remarks
 * The parser owns the sets and the catalog re-exports them, so completion and
 * validation cannot drift apart. Enum values come from `@sam-lang/spec`, the
 * same source the parser validates against. This module is pure data: it has
 * no I/O and does not parse source.
 */
export { AGENT_PROPERTIES, PERMISSION_PROPERTIES };
export { CAPABILITY_PROPERTY_NAMES };
export { CHECK_PROPERTIES };
export { API_METHODS } from "@sam-lang/spec";
export { API_PROPERTIES } from "./parsers/parseApi";
export { PROVIDER_PROPERTIES };

/** Top-level declaration keywords, including the capability kinds. */
export const TOP_LEVEL_KEYWORDS = [
  "edition",
  "schema",
  "provider",
  "agent",
  "flow",
  "check",
  "api",
  ...Object.values(CapabilityKind),
] as const;

/** Values accepted by `agent { runner: ... }`. */
export const AGENT_RUNNER_VALUES: readonly string[] = Object.values(
  AgentRunner,
);

/** Values accepted by `agent { reasoning_effort: ... }`. */
export const REASONING_EFFORTS: readonly string[] = REASONING_EFFORT_VALUES;

/** Values accepted by `agent { permission_mode: ... }`. */
export const PERMISSION_MODES: readonly string[] = CLAUDE_PERMISSION_MODES;

/** Values accepted by `permissions { auth: ... }`. */
export const PERMISSION_AUTH_MODES: readonly string[] = PERMISSION_AUTH_VALUES;

/** Values accepted by `provider { protocol: ... }`. */
export const PROVIDER_PROTOCOLS: readonly string[] = Object.values(
  ProviderProtocol,
);

/** Values accepted by `vcs { mode: ... }`. */
export const VCS_MODES: readonly string[] = Object.values(VcsMode);

/** Values accepted by `vcs { publish: ... }`. */
export const VCS_PUBLISH_VALUES: readonly string[] = Object.values(VcsPublish);

/** Values accepted by `vcs { keep: ... }`. */
export const VCS_KEEP_VALUES: readonly string[] = Object.values(VcsKeep);

/** Values accepted by `vcs { share: ... }`. */
export const VCS_SHARE_VALUES: readonly string[] = Object.values(VcsShare);

/** Values accepted by `forge { auth: ... }`. */
export const FORGE_AUTH_VALUES: readonly string[] = Object.values(ForgeAuth);

/** Provider values accepted by each capability kind. */
export const CAPABILITY_PROVIDER_VALUES: Record<string, readonly string[]> = {
  [CapabilityKind.VCS]: Object.values(VcsProvider),
  [CapabilityKind.FORGE]: Object.values(ForgeProvider),
  [CapabilityKind.SANDBOX]: Object.values(SandboxProvider),
  [CapabilityKind.DOCUMENT]: Object.values(DocumentProvider),
};

/** Property values that are a closed set, keyed by property name. */
export const AGENT_PROPERTY_VALUES: Record<string, readonly string[]> = {
  runner: AGENT_RUNNER_VALUES,
  reasoning_effort: REASONING_EFFORTS,
  permission_mode: PERMISSION_MODES,
};

/** Values accepted by properties inside a `permissions` block. */
export const PERMISSION_PROPERTY_VALUES: Record<string, readonly string[]> = {
  auth: PERMISSION_AUTH_MODES,
};

/** Values accepted by properties inside a `provider` declaration. */
export const PROVIDER_PROPERTY_VALUES: Record<string, readonly string[]> = {
  protocol: PROVIDER_PROTOCOLS,
};

/** Values accepted by properties inside capability declarations. */
export const CAPABILITY_PROPERTY_VALUES: Record<string, readonly string[]> = {
  mode: VCS_MODES,
  publish: VCS_PUBLISH_VALUES,
  keep: VCS_KEEP_VALUES,
  share: VCS_SHARE_VALUES,
  auth: FORGE_AUTH_VALUES,
};
