/** What a flow body is made of. */

import type { SourceSpan } from "@sam-lang/diagnostics";
import type { ExpressionNode } from "./expressions";

export type StatementNode = (
  | {
      type: "LetStatement";
      name: string | string[];
      value: ExpressionNode;
      /** Source range of the first declared name. */
      nameSpan?: SourceSpan;
      /** Written with `?`: a failed result ends the flow. */
      propagate?: true;
    } // e.g., let x = 5;
  | {
      type: "IfStatement";
      condition: ExpressionNode;
      thenBranch: StatementNode[];
      elseBranch?: StatementNode[];
    } // e.g., if (x > 0) { ... } else { ... }
  | { type: "ReturnStatement"; value?: ExpressionNode } // e.g., return x;
  | { type: "ExpressionStatement"; expression: ExpressionNode; propagate?: true } // e.g., use MyAgent<TSchema>("input");
  | ForStatementNode
  | BreakStatementNode
  | ContinueStatementNode
  | StopStatementNode
  | YieldStatementNode
) & {
  /** Source range of the statement. */
  span?: SourceSpan;
};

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
