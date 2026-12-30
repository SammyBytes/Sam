import { semanticError } from "@sam-lang/diagnostics";
import type { StatementNode } from "../../ast";
import type { ValidationContext } from "../context";
import { validateExpression } from "./expressions";
import { validateForLoop } from "./loops";

export function validateStatements(
  statements: StatementNode[],
  ctx: ValidationContext,
): void {
  for (const stmt of statements) {
    switch (stmt.type) {
      case "LetStatement": {
        validateExpression(stmt.value, ctx);
        if (typeof stmt.name === "string") {
          ctx.declaredSymbols.set(stmt.name, "Variable");
        } else {
          for (const name of stmt.name) {
            ctx.declaredSymbols.set(name, "Variable");
          }
        }
        break;
      }
      case "ExpressionStatement":
        validateExpression(stmt.expression, ctx);
        break;
      case "ReturnStatement":
        if (stmt.value) validateExpression(stmt.value, ctx);
        break;
      case "ForStatement":
        validateForLoop(stmt, false, ctx);
        break;

      case "YieldStatement": {
        const currentLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (!currentLoop || !currentLoop.isExpression) {
          semanticError(
            `SemanticError: 'yield' in flow '${ctx.flowName}' can only be used inside a 'for' expression (e.g. 'let x = for ...').`,
          );
        }
        currentLoop.hasYield = true;
        currentLoop.yieldCount = (currentLoop.yieldCount || 0) + 1;

        if (currentLoop.yieldCount > 1) {
          semanticError(
            `SemanticError: 'for' expression in flow '${ctx.flowName}' can only contain one 'yield' statement.`,
          );
        }

        validateExpression(stmt.value, ctx);
        break;
      }

      case "BreakStatement":
        if (ctx.loopStack.length === 0) {
          semanticError(
            `SemanticError: 'break' in flow '${ctx.flowName}' can only be used inside a 'for' loop.`,
          );
        }
        const currentLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (currentLoop?.kind === "bounded") {
          semanticError(
            `SemanticError: 'break' cannot leave a bounded 'loop' in flow '${ctx.flowName}'. Use 'stop \"reason\"' instead.`,
          );
        }
        if (currentLoop?.parallel !== undefined) {
          semanticError(
            `SemanticError: 'break' is not allowed inside a parallel 'for' loop in flow '${ctx.flowName}'.`,
          );
        }
        break;
      case "StopStatement": {
        const nearestLoop = ctx.loopStack[ctx.loopStack.length - 1];
        if (!nearestLoop || nearestLoop.kind !== "bounded") {
          semanticError(
            `SemanticError: 'stop' in flow '${ctx.flowName}' can only be used directly inside a bounded 'loop'.`,
          );
        }
        validateExpression(stmt.reason, ctx);
        if (stmt.value) validateExpression(stmt.value, ctx);
        break;
      }
      case "ContinueStatement":
        if (ctx.loopStack.length === 0) {
          semanticError(
            `SemanticError: 'continue' in flow '${ctx.flowName}' can only be used inside a 'for' loop.`,
          );
        }
        break;
      case "IfStatement":
        validateExpression(stmt.condition, ctx);
        validateStatements(stmt.thenBranch, {
          flowName: ctx.flowName,
          apiArity: ctx.apiArity,
          mcpTools: ctx.mcpTools,
          storeFields: ctx.storeFields,
          storePrivate: ctx.storePrivate,
          storeOptional: ctx.storeOptional,
          publishable: ctx.publishable,
          declaredSymbols: ctx.declaredSymbols,
          loopStack: ctx.loopStack,
        });
        if (stmt.elseBranch) {
          validateStatements(stmt.elseBranch, {
            flowName: ctx.flowName,
            apiArity: ctx.apiArity,
            mcpTools: ctx.mcpTools,
            storeFields: ctx.storeFields,
            storePrivate: ctx.storePrivate,
            storeOptional: ctx.storeOptional,
          publishable: ctx.publishable,
            declaredSymbols: ctx.declaredSymbols,
            loopStack: ctx.loopStack,
          });
        }
        break;
    }
  }
}
