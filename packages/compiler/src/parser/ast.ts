//------------------------------------------------------------------
// AST Node Types for Schema and Agent Declarations
//------------------------------------------------------------------

import type {
  AgentRunnerKind,
  ApiMethod,
  CapabilityKindValue,
  ProviderProtocolKind,
} from "@sam-lang/spec";
import type { SourceSpan } from "@sam-lang/diagnostics";

export type CommonTypes =
  | { type: "Identifier"; value: string } // e.g., "string", "number", "boolean"
  | { type: "StringLiteral"; value: string } // e.g., "string"
  | { type: "NumberLiteral"; value: number } // e.g., 42
  | { type: "BooleanLiteral"; value: boolean } // e.g., true
  | { type: "EnvLiteral"; value: string };

// ------------------------------------------------------------------
// Schema Types (v0.1.0)
// ------------------------------------------------------------------
export interface FieldNode {
  type: "FieldDefinition";
  name: string; // e.g., "active", "name"
  fieldType: TypeAnnotation; // e.g., "string", "number", "boolean"
  /** Its values are never shown to a model. */
  sensitive?: boolean;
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

/** Explicit permissions declared inside an agent's `permissions` block. */
export interface AgentPermissions {
  /** Comma-separated model allow-list. */
  allowedModels?: string;
  /** Authorizes workspace writes. Denied when omitted. */
  allowWrites?: boolean;
  /** Comma-separated globs the agent may change. Required with `allow_writes`. */
  allowPaths?: string;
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

export type StatementNode = (
  | {
      type: "LetStatement";
      name: string | string[];
      value: ExpressionNode;
      /** Source range of the first declared name. */
      nameSpan?: SourceSpan;
    } // e.g., let x = 5;
  | {
      type: "IfStatement";
      condition: ExpressionNode;
      thenBranch: StatementNode[];
      elseBranch?: StatementNode[];
    } // e.g., if (x > 0) { ... } else { ... }
  | { type: "ReturnStatement"; value?: ExpressionNode } // e.g., return x;
  | { type: "ExpressionStatement"; expression: ExpressionNode } // e.g., use MyAgent<TSchema>("input");
  | ForStatementNode
  | BreakStatementNode
  | ContinueStatementNode
  | StopStatementNode
  | YieldStatementNode
) & {
  /** Source range of the statement. */
  span?: SourceSpan;
};

/**
 * ExpressionNode represents the different types of expressions that can be used in the Sam language.
 * It includes identifiers, literals, binary expressions, unary expressions, template literals,
 * member expressions, call expressions, use expressions, parallel expressions, and array expressions.
 */
export type ExpressionNode =
  | { type: "Identifier"; name: string; span?: SourceSpan } // e.g., x
  | { type: "Literal"; value: string | number | boolean } // e.g., 42, "hello", true
  | {
      type: "BinaryExpression";
      operator: "==" | "!=" | "<" | ">";
      left: ExpressionNode;
      right: ExpressionNode;
    } // e.g., x == 5
  | {
      type: "UnaryExpression";
      operator: "!";
      argument: ExpressionNode;
    }
  | {
      type: "TemplateLiteral";
      quasis: Array<{ type: "TemplateElement"; value: string }>;
      expressions: ExpressionNode[];
    } // e.g., `Hello, ${name}!`
  | {
      type: "MemberExpression";
      object: ExpressionNode;
      property: string;
      /** Source range of the property name. */
      propertySpan?: SourceSpan;
    } // e.g., obj.prop
  | {
      type: "CallExpression";
      callee: ExpressionNode;
      arguments: ExpressionNode[];
    }
  | UseExpressionNode
  | CheckExpressionNode
  | ApiCallExpressionNode
  | ApproveExpressionNode
  | { type: "ArrayExpression"; elements: ExpressionNode[] }
  | ForStatementNode
  | LoopExpressionNode;

/**
 * Invokes a runtime-executed `check` declaration.
 *
 * @example
 * ```sb
 * let run = check Tests
 * ```
 */
export interface CheckExpressionNode {
  type: "CheckExpression";
  checkName: string;
  /** Source range of the whole `check ...` expression. */
  span?: SourceSpan;
  /** Source range of the check name. */
  checkNameSpan?: SourceSpan;
}

export type UseExpressionNode = {
  type: "UseExpression";
  variant: "safe" | "unsafe";
  agentName: string;
  inputPrompt: ExpressionNode;
  schema?: string;
  /** Source range of the whole `use` expression. */
  span?: SourceSpan;
  /** Source range of the agent reference. */
  agentSpan?: SourceSpan;
  /** Source range of the schema reference inside `<...>`. */
  schemaSpan?: SourceSpan;
};

//------------------------------------------------------------------
// Provider Types (v0.5.0)
//------------------------------------------------------------------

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

export const SUPPORTED_EDITIONS = ["2026"] as const;
export type SamEdition = (typeof SUPPORTED_EDITIONS)[number]; // The edition of the Sam language, e.g., "2026"
export const DEFAULT_EDITION: SamEdition = "2026"; // The default edition of the Sam language

//-------------
// Type Annotations for AST Nodes (v0.7.0)
//-------------

export type TypeAnnotation =
  | { kind: "BaseType"; name: string; span?: SourceSpan }
  | { kind: "ArrayType"; elementType: TypeAnnotation; span?: SourceSpan }
  | { kind: "EnumType"; values: string[]; span?: SourceSpan };

export interface ForStatementNode {
  type: "ForStatement";
  iterator: string; // The variable name used in the for loop, e.g., "item"
  iterable: ExpressionNode; // The expression representing the iterable, e.g., an array or collection
  parallel?: ExpressionNode; // Indicates if the for loop is parallel (true) or sequential (false)
  ordered?: boolean; // Indicates if the parallel execution should maintain order (true) or not (false)
  body: StatementNode[]; // Array of statements that make up the body of the for loop
  /** Source range of the iterator name. */
  iteratorSpan?: SourceSpan;
  /** Source range of the whole loop. */
  span?: SourceSpan;
}

export interface BreakStatementNode {
  type: "BreakStatement";
}

export interface ContinueStatementNode {
  type: "ContinueStatement";
}

/**
 * Ends a bounded `loop` and records why it stopped.
 *
 * @remarks
 * `stop` is a statement, not a value. The optional second expression becomes
 * the `value` of the loop result.
 *
 * @example
 * ```sb
 * stop "passed", run
 * ```
 */
export interface StopStatementNode {
  type: "StopStatement";
  reason: ExpressionNode;
  value?: ExpressionNode;
}

/**
 * A loop with a mandatory round cap.
 *
 * @remarks
 * Unlike `for`, a `loop` does not iterate a collection. It runs its body
 * until a `stop` statement or the round cap, and evaluates to
 * `{ value, rounds, stop_reason }`. The cap is always present, so a flow
 * cannot loop forever.
 *
 * @example
 * ```sb
 * let repair = loop with { max_rounds: 3 } {
 *   let run = check Tests
 *
 *   if (run.ok) {
 *     stop "passed", run
 *   }
 * }
 * ```
 */
export interface LoopExpressionNode {
  type: "LoopExpression";
  maxRounds: ExpressionNode;
  body: StatementNode[];
  /** Source range of the whole loop. */
  span?: SourceSpan;
}

//------------------------------------------------------------------
// Yield Statement Node (v0.7.0)
//------------------------------------------------------------------
export interface YieldStatementNode {
  type: "YieldStatement";
  value: ExpressionNode; // The expression that is being yielded, e.g., yield x;
}

//------------------------------------------------------------------
// Check declarations (v0.9.0)
//------------------------------------------------------------------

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

/** `approve "question" (value)`. */
export interface ApproveExpressionNode {
  type: "ApproveExpression";
  /** The question, fixed in the source. */
  message: string;
  value: ExpressionNode;
  span?: SourceSpan;
}

/** `call Name(args)`. */
export interface ApiCallExpressionNode {
  type: "ApiCallExpression";
  apiName: string;
  arguments: ExpressionNode[];
  span?: SourceSpan;
  apiSpan?: SourceSpan;
}

//------------------------------------------------------------------
// AST Node Types
//------------------------------------------------------------------

export type ASTNode =
  | SchemaNode
  | AgentNode
  | FlowNode
  | ProviderNode
  | CheckNode
  | CapabilityNode
  | ApiNode;

export interface ProgramNode {
  type: "Program";
  edition: SamEdition; // The edition of the Sam language, e.g., "2026"
  body: ASTNode[]; // Array of AST nodes, which can include schema declarations and other constructs
}
