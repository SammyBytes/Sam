import { semanticError } from "@sam-lang/diagnostics";
import type { ForStatementNode, LoopExpressionNode } from "../../ast";
import type { LoopContext, ValidationContext } from "../context";
import { validateStatements } from "./statements";
import { validateExpression } from "./expressions";

export function validateForLoop(
  loopNode: ForStatementNode,
  isExpression: boolean,
  ctx: ValidationContext,
): void {
  if (ctx.declaredSymbols.has(loopNode.iterator)) {
    semanticError(
      `SemanticError: Loop iterator '${loopNode.iterator}' in flow '${ctx.flowName}' conflicts with a reserved or declared identifier.`,
    );
  }

  validateExpression(loopNode.iterable, ctx);

  if (loopNode.parallel) {
    validateExpression(loopNode.parallel, ctx);
    if (loopNode.parallel.type === "Literal") {
      const val = loopNode.parallel.value;
      if (typeof val !== "number" || !Number.isInteger(val) || val <= 0) {
        semanticError(
          `SemanticError: 'parallel' concurrency limit in flow '${ctx.flowName}' must be a positive integer.`,
        );
      }
    }
  }

  const loopSymbols = new Map(ctx.declaredSymbols);
  loopSymbols.set(loopNode.iterator, "LoopIterator");

  const loopContext: LoopContext = {
    kind: "for",
    isExpression,
    hasYield: false,
    parallel: loopNode.parallel,
    ordered: loopNode.ordered,
  };

  validateStatements(loopNode.body, {
    flowName: ctx.flowName,
    apiArity: ctx.apiArity,
    mcpTools: ctx.mcpTools,
    storeFields: ctx.storeFields,
    storePrivate: ctx.storePrivate,
    storeOptional: ctx.storeOptional,
    publishable: ctx.publishable,
    declaredSymbols: loopSymbols,
    loopStack: [...ctx.loopStack, loopContext],
  });

  if (loopContext.ordered !== undefined && loopContext.parallel === undefined) {
    semanticError(
      `SemanticError: 'for' loop in flow '${ctx.flowName}' has 'ordered' option without 'parallel' option.`,
    );
  }

  if (isExpression && !loopContext.hasYield) {
    semanticError(
      `SemanticError: 'for' expression in flow '${ctx.flowName}' must contain at least one 'yield' statement.`,
    );
  }
}

export function validateLoopExpression(
  loopNode: LoopExpressionNode,
  ctx: ValidationContext,
): void {
  validateExpression(loopNode.maxRounds, ctx);

  if (loopNode.maxRounds.type === "Literal") {
    const value = loopNode.maxRounds.value;
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value <= 0
    ) {
      semanticError(
        `SemanticError: 'max_rounds' in flow '${ctx.flowName}' must be a positive integer.`,
      );
    }
  }

  const loopContext: LoopContext = {
    kind: "bounded",
    isExpression: false,
    hasYield: false,
  };

  validateStatements(loopNode.body, {
    flowName: ctx.flowName,
    apiArity: ctx.apiArity,
    mcpTools: ctx.mcpTools,
    storeFields: ctx.storeFields,
    storePrivate: ctx.storePrivate,
    storeOptional: ctx.storeOptional,
    publishable: ctx.publishable,
    declaredSymbols: new Map(ctx.declaredSymbols),
    loopStack: [...ctx.loopStack, loopContext],
  });
}
