import { semanticError } from "@sam-lang/diagnostics";
import type { ExpressionNode } from "../../ast";
import type { ValidationContext } from "../context";
import { validateForLoop, validateLoopExpression } from "./loops";
import { validateStoreCall } from "./storeCall";
import { validateBuiltinArguments } from "./builtins";

export function validateExpression(
  expr: ExpressionNode,
  ctx: ValidationContext,
): void {
  switch (expr.type) {
    case "CallExpression": {
      validateBuiltinArguments(expr, ctx);
      validateExpression(expr.callee, ctx);
      for (const arg of expr.arguments) validateExpression(arg, ctx);
      break;
    }
    case "ArrayExpression":
      for (const el of expr.elements) validateExpression(el, ctx);
      break;

    case "BinaryExpression":
      validateExpression(expr.left, ctx);
      validateExpression(expr.right, ctx);
      break;
    case "UnaryExpression":
      validateExpression(expr.argument, ctx);
      break;
    case "MemberExpression":
      validateExpression(expr.object, ctx);
      break;
    case "TemplateLiteral":
      for (const sub of expr.expressions) validateExpression(sub, ctx);
      break;

    case "UseExpression":
      for (const { store, field } of expr.reads ?? []) {
        if (!ctx.storePrivate.get(store)?.has(field)) {
          semanticError(`SemanticError: Flow '${ctx.flowName}': 'reads' takes a 'sensitive' field of a store, and '${store}.${field}' is not one.`);
        }
      }
      validateExpression(expr.inputPrompt, ctx);
      break;

    case "CheckExpression": {
      if (ctx.declaredSymbols.get(expr.checkName) !== "Check") {
        semanticError(
          `SemanticError: Flow '${ctx.flowName}' references an undeclared check '${expr.checkName}'.`,
        );
      }
      break;
    }

    case "ApiCallExpression": {
      const expected = ctx.apiArity.get(expr.apiName);
      if (expected === undefined) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' calls an undeclared api '${expr.apiName}'.`);
      }
      if (expr.arguments.length !== expected) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' calls '${expr.apiName}' with ${expr.arguments.length} argument(s); it takes ${expected}.`);
      }
      for (const arg of expr.arguments) validateExpression(arg, ctx);
      break;
    }

    case "McpCallExpression": {
      const tools = ctx.mcpTools.get(expr.server);
      if (!tools?.has(expr.tool)) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' calls '${expr.server}.${expr.tool}', which mcp '${expr.server}' does not list in 'tools'.`);
      }
      for (const arg of expr.arguments) validateExpression(arg.value, ctx);
      break;
    }

    case "StoreCallExpression":
      validateStoreCall(expr, ctx);
      if (expr.record) validateExpression(expr.record, ctx);
      for (const field of expr.fields) validateExpression(field.value, ctx);
      break;

    case "ApproveExpression":
      validateExpression(expr.value, ctx);
      break;

    case "PublishExpression": {
      const problem = ctx.publishable.get(expr.vcsName) ?? "is not a declared vcs or document";
      if (problem) {
        semanticError(`SemanticError: Flow '${ctx.flowName}' cannot publish '${expr.vcsName}', which ${problem}.`);
      }
      validateExpression(expr.title, ctx);
      validateExpression(expr.body, ctx);
      break;
    }

    case "ForStatement":
      validateForLoop(expr, true, ctx);
      break;

    case "LoopExpression":
      validateLoopExpression(expr, ctx);
      break;
  }
}
