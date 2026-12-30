import { semanticError } from "@sam-lang/diagnostics";
import type { ExpressionNode } from "../../ast";
import type { ValidationContext } from "../context";

/** `file` and `chunk` take literal arguments that can be checked now. */
export function validateBuiltinArguments(expr: Extract<ExpressionNode, { type: "CallExpression" }>, ctx: ValidationContext): void {
  if (expr.callee.type === "Identifier" && expr.callee.name === "file") {
    if (expr.arguments.length !== 1) {
      semanticError(
        `SemanticError: Builtin 'file' in flow '${ctx.flowName}' expects 1 argument (path), got ${expr.arguments.length}.`,
      );
    }
    const pathArg = expr.arguments[0];
    if (pathArg?.type === "Literal") {
      if (typeof pathArg.value === "string" && /(^|[\\/])(?![^\\/]*\.(example|sample|template)$)(\.env(rc)?(\.[^\\/]*)?|(?!(example|sample|template)\.env$)[^\\/]+\.env)$/i.test(pathArg.value)) {
        semanticError(`SemanticError: Flow '${ctx.flowName}': 'file' cannot read '${pathArg.value}': it holds environment variables.`);
      }
      if (typeof pathArg.value !== "string" || pathArg.value.trim() === "") {
        semanticError(
          `SemanticError: Builtin 'file' in flow '${ctx.flowName}' expects a non-empty relative path.`,
        );
      }
    }
  }
  if (expr.callee.type === "Identifier" && expr.callee.name === "chunk") {
    if (expr.arguments.length !== 2) {
      semanticError(
        `SemanticError: Builtin 'chunk' in flow '${ctx.flowName}' expects 2 arguments (text, maxChars), got ${expr.arguments.length}.`,
      );
    }
    const maxCharsArg = expr.arguments[1];
    if (maxCharsArg?.type === "Literal") {
      if (
        typeof maxCharsArg.value !== "number" ||
        !Number.isInteger(maxCharsArg.value) ||
        maxCharsArg.value <= 0
      ) {
        semanticError(
          `SemanticError: Builtin 'chunk' in flow '${ctx.flowName}' expects a positive integer for 'maxChars'.`,
        );
      }
    }
  }
}
