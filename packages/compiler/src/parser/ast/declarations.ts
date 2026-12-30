/** `schema`, `flow`, `check` and `api`. */

import type { ApiMethod, StoreProvider } from "@sam-lang/spec";
import type { SourceSpan } from "@sam-lang/diagnostics";
import type { CommonTypes, TypeAnnotation } from "./common";
import type { StatementNode } from "./statements";

// ------------------------------------------------------------------
// Schema Types (v0.1.0)
// ------------------------------------------------------------------
export interface FieldNode {
  type: "FieldDefinition";
  name: string; // e.g., "active", "name"
  fieldType: TypeAnnotation; // e.g., "string", "number", "boolean"
  /** Its values are never shown to a model. */
  sensitive?: boolean;
  /** No two records of a store, or items of a list, may share its value. */
  unique?: boolean;
  /** May be absent; reading it takes a default with `??`. */
  optional?: boolean;
  /** Source range from the field name through its type annotation. */
  span?: SourceSpan;
}

export interface SchemaNode {
  type: "SchemaDeclaration";
  name: string; // e.g., "TestSchema"
  fields: FieldNode[]; // Array of field definitions within the schema example: [{ name: "active", fieldType: "boolean" }]
  /** Source range from the `schema` keyword through the closing brace. */
  span?: SourceSpan;
  /** Source range of the schema name. */
  nameSpan?: SourceSpan;
}

// ------------------------------------------------------------------
// Agent Types (v0.2.0)
// ------------------------------------------------------------------

export interface FlowNode {
  type: "FlowDeclaration";
  name: string; // e.g., "MyFlow"
  params: Array<{
    name: string;
    type: TypeAnnotation;
    /** Source range of the parameter name. */
    nameSpan?: SourceSpan;
  }>; // Array of flow parameters with their names and types
  isPrivate: boolean; // Indicates if the flow is private
  body: StatementNode[]; // Array of statements that make up the body of the flow
  /** Source range from `flow` (or `private`) through the closing brace. */
  span?: SourceSpan;
  /** Source range of the flow name. */
  nameSpan?: SourceSpan;
}

/**
 * A runtime-executed command declared once and invoked from flows.
 *
 * @remarks
 * The agent never runs the command and cannot report a different result. The
 * runtime spawns `command` in `cwd`, waits up to `timeoutMs` and returns
 * `{ ok, exit_code, output_tail }`.
 *
 * @example
 * ```sb
 * check Tests {
 *   run: "bun test",
 *   cwd: ".",
 *   timeout: 120s
 * }
 * ```
 */
export interface CheckNode {
  type: "CheckDeclaration";
  name: string;
  /** Shell command to run. */
  command: string;
  /** Working directory, relative to the host process or absolute. */
  cwd: string;
  /** Maximum runtime in milliseconds. */
  timeoutMs: number;
  /** Source range from the `check` keyword through the closing brace. */
  span?: SourceSpan;
  /** Source range of the check name. */
  nameSpan?: SourceSpan;
}

//------------------------------------------------------------------
// HTTP calls made by Sam
//------------------------------------------------------------------

export type ApiValue =
  | Exclude<CommonTypes, { type: "BooleanLiteral" }>
  | { type: "DurationLiteral"; value: number };

/** One tool of an MCP server. `mut` marks one that changes something. */
export interface McpTool {
  name: string;
  mutates: boolean;
}

/** An `mcp` declaration: a local server (`command`) or a remote one (`url`). */
export interface McpNode {
  type: "McpDeclaration";
  name: string;
  command?: string;
  args: string[];
  url?: string;
  /** Name of the variable holding the bearer token. */
  token?: string;
  /** Names of the variables a local server gets. */
  env: string[];
  tools: McpTool[];
  span?: SourceSpan;
  nameSpan?: SourceSpan;
}

/** An `api` declaration: the program fixes where it goes and with which credential. */
export interface ApiNode {
  type: "ApiDeclaration";
  name: string;
  params: FlowNode["params"];
  method: ApiMethod;
  baseUrl: Extract<ApiValue, { type: "StringLiteral" | "EnvLiteral" }>;
  path: string;
  /** A literal is a `lint/literal-secret` error. */
  token?: Extract<ApiValue, { type: "StringLiteral" | "EnvLiteral" }>;
  tokenSpan?: SourceSpan;
  tokenHeader?: string;
  /** Parameter sent as the JSON body. */
  body?: string;
  /** Schema of the JSON response. */
  returns?: string;
  timeoutMs: number;
  retries: number;
  idempotencyHeader?: string;
  maxCalls: number;
  span?: SourceSpan;
  nameSpan?: SourceSpan;
}

/** `store Name { ... }`: records a flow keeps between runs. */
export interface StoreNode {
  type: "StoreDeclaration";
  name: string;
  provider: StoreProvider;
  schema: string;
  keep?: number;
  /** A field no two kept records may share. */
  /** Where `sqlite` writes, inside the project. */
  path?: string;
  /** `encryption_key: env("...")`: the variable, never the key. */
  keyEnv?: string;
  span?: SourceSpan;
  nameSpan?: SourceSpan;
}
