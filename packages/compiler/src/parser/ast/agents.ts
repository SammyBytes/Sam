/** `agent`, `provider` and capability declarations. */

import type { AgentRunnerKind, CapabilityKindValue, ProviderProtocolKind } from "@sam-lang/spec";
import type { SourceSpan } from "@sam-lang/diagnostics";
import type { CommonTypes } from "./common";

/** Explicit permissions declared inside an agent's `permissions` block. */
export interface AgentPermissions {
  /** Comma-separated model allow-list. */
  allowedModels?: string;
  /** Authorizes workspace writes. Denied when omitted. */
  allowWrites?: boolean;
  /** Comma-separated globs the agent may change. Required with `allow_writes`. */
  allowPaths?: string;
  /** Lets the agent run shell commands. Denied when omitted; needs `allow_writes`. */
  allowCommands?: boolean;
  /** Lets the agent search and read the web. Denied when omitted. */
  allowWeb?: boolean;
  /** Authentication the run expects. */
  auth?: "session" | "api_key";
}

export type AgentPropertyType =
  | { type: "Identifier"; value: AgentRunnerKind | (string & {}) } // e.g., "opencode", "mock", "openai-compatible", "anthropic"
  | { type: "StringLiteral"; value: string } // e.g., "./src"
  | { type: "NumberLiteral"; value: number } // e.g., 42
  | { type: "DurationLiteral"; value: number } // milliseconds, e.g. 60000 for `60s`
  | { type: "BooleanLiteral"; value: boolean } // e.g., true
  | { type: "EnvLiteral"; value: string } // e.g., "MY_ENV_VAR"
  | { type: "CapabilityList"; value: string[] } // e.g., `capabilities: [Worktree, Origin]`
  | { type: "PermissionsBlock"; value: AgentPermissions }; // e.g., `permissions { allow_writes: true }`

export interface AgentPropertyNode {
  type: "AgentProperty";
  name: string; // e.g., "name", "version"
  value: AgentPropertyType; // The value of the property, which can be one of the defined types
  /** Source range from the property name through its value. */
  span?: SourceSpan;
}

export interface AgentNode {
  type: "AgentDeclaration";
  name: string; // e.g., "MyAgent"
  properties: AgentPropertyNode[]; // Array of agent properties
  /** Source range from the `agent` keyword through the closing brace. */
  span?: SourceSpan;
  /** Source range of the agent name. */
  nameSpan?: SourceSpan;
}

// ------------------------------------------------------------------
// Flow Types (v0.3.0)
// ------------------------------------------------------------------

export type ProviderTypes =
  | { type: "Identifier"; value: ProviderProtocolKind } // e.g., "openai-compatible", "anthropic"
  | Exclude<CommonTypes, { type: "Identifier" }>; // e.g., string, number, boolean, env

export interface ProviderPropertyNode {
  type: "ProviderProperty";
  name: string; // e.g., "protocol", "apiKey"
  value: ProviderTypes; // The value of the property, which can be one of the defined types
  /** Source range from the property name through its value. */
  span?: SourceSpan;
}

export interface ProviderNode {
  type: "ProviderDeclaration";
  name: string; // e.g., "MyProvider"
  properties: ProviderPropertyNode[]; // Array of provider properties
  /** Source range from the `provider` keyword through the closing brace. */
  span?: SourceSpan;
  /** Source range of the provider name. */
  nameSpan?: SourceSpan;
}

//------------------------------------------------------------------
// Capability Types (v0.9.0)
//------------------------------------------------------------------

export type CapabilityPropertyValue =
  | { type: "Identifier"; value: string }
  | { type: "StringLiteral"; value: string }
  | { type: "NumberLiteral"; value: number }
  | { type: "BooleanLiteral"; value: boolean }
  | { type: "EnvLiteral"; value: string }
  | { type: "StringList"; value: string[] }; // e.g., `verify: ["bun test"]`

export interface CapabilityPropertyNode {
  type: "CapabilityProperty";
  name: string;
  value: CapabilityPropertyValue;
  /** Source range from the property name through its value. */
  span?: SourceSpan;
}

/**
 * A top-level capability declaration such as `vcs Worktree { ... }`.
 *
 * @remarks
 * `kind` is not a keyword. The parser accepts `IDENT IDENT {` at the top level
 * and validates the kind against the registry in `@sam-lang/spec`, so a new
 * backend or kind does not change the grammar.
 */
export interface CapabilityNode {
  type: "CapabilityDeclaration";
  kind: CapabilityKindValue | (string & {});
  name: string;
  properties: CapabilityPropertyNode[];
  /** Source range from the capability kind through the closing brace. */
  span?: SourceSpan;
  /** Source range of the capability name. */
  nameSpan?: SourceSpan;
}

//------------------------------------------------------------------
// Edition Supported (v0.6.0)
//------------------------------------------------------------------
