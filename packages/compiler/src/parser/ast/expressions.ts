/** What produces a value. */

import type { SourceSpan } from "@sam-lang/diagnostics";
import type { StoreOperation } from "@sam-lang/spec";
import type { StatementNode, ForStatementNode } from "./statements";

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
      operator: "==" | "!=" | "<" | ">" | "??";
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
  | StoreCallExpressionNode
  | McpCallExpressionNode
  | ApproveExpressionNode
  | PublishExpressionNode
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
  /** `reads [Store.field]`: private fields this call may receive. */
  reads?: { store: string; field: string }[];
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

/** `approve "question" (value)`. */
export interface ApproveExpressionNode {
  type: "ApproveExpression";
  /** The question, fixed in the source. */
  message: string;
  value: ExpressionNode;
  span?: SourceSpan;
}

/** `publish Copy(title, body)`: Sam publishes the run's shared copy. */
export interface PublishExpressionNode {
  type: "PublishExpression";
  vcsName: string;
  title: ExpressionNode;
  body: ExpressionNode;
  span?: SourceSpan;
}

/** `server.tool(name: value)`, a call to a tool of a declared `mcp` server. */
export interface McpCallExpressionNode {
  type: "McpCallExpression";
  server: string;
  tool: string;
  arguments: { name: string; value: ExpressionNode }[];
  /** `approve: true`: a person is asked before the call is made. */
  approve?: true;
  schema?: string;
  span?: SourceSpan;
  toolSpan?: SourceSpan;
}

/** `Name.append(...)` and the other operations of a `store`. */
export interface StoreCallExpressionNode {
  type: "StoreCallExpression";
  store: string;
  operation: StoreOperation;
  /** `append(value)`: the whole record. */
  record?: ExpressionNode;
  /** Named arguments: the record of `append`, the filters of the others. */
  fields: { name: string; value: ExpressionNode }[];
  /** `n` of `last(n)`. */
  limit?: number;
  span?: SourceSpan;
  storeSpan?: SourceSpan;
  operationSpan?: SourceSpan;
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
