import { apiVariableName } from "../generateApi";
import type { ExpressionNode } from "../../../parser/ast";
import { checkVariableName } from "../generateCheck";
import {
  callOptions,
  escapeTemplateChunk,
  type GenerateContext,
  MAPPING_BINARY_OPERATOR,
} from "./context";

/** Emits the TypeScript expression for a `.sb` expression. */
export function generateExpression(
  expression: ExpressionNode,
  context: GenerateContext,
): string {
  switch (expression.type) {
    case "Literal":
      return JSON.stringify(expression.value);
    case "Identifier":
      return expression.name;
    case "TemplateLiteral": {
      let result = "`";
      expression.quasis.forEach((quasi, index) => {
        result += escapeTemplateChunk(quasi.value);
        const interpolated = expression.expressions[index];
        if (interpolated !== undefined) {
          const exprCode = generateExpression(interpolated, context);
          result += `\${typeof (${exprCode}) === "object" && (${exprCode}) !== null ? JSON.stringify(${exprCode}) : (${exprCode})}`;
        }
      });
      return `${result}\``;
    }
    case "MemberExpression": {
      const object = generateExpression(expression.object, context);
      return `${object}.${expression.property}`;
    }
    case "BinaryExpression": {
      const left = generateExpression(expression.left, context);
      const right = generateExpression(expression.right, context);
      const operator =
        MAPPING_BINARY_OPERATOR[expression.operator] || expression.operator;
      return `${left} ${operator} ${right}`;
    }
    case "UnaryExpression": {
      const argument = generateExpression(expression.argument, context);
      return `${expression.operator}${argument}`;
    }
    case "UseExpression": {
      const inputPrompt = generateExpression(expression.inputPrompt, context);
      const name = JSON.stringify(expression.agentName);
      const isSafe = expression.variant === "safe";
      const optionsArg = callOptions(context, expression);
      if (!isSafe) {
        return `await sam.useUnsafe(${name}, ${inputPrompt}${optionsArg})`;
      }
      const schema = `${expression.schema}Schema`;
      return `await sam.use(${name}, ${inputPrompt}, ${schema}${optionsArg})`;
    }
    case "CheckExpression": {
      const optionsArg = callOptions(context, expression);
      return `await runCheck(${checkVariableName(expression.checkName)}${optionsArg})`;
    }
    case "ApiCallExpression": {
      const args = expression.arguments.map((arg) => generateExpression(arg, context)).join(", ");
      const signal = context.signalName ? `, { signal: ${context.signalName} }` : "";
      return `await sam.call(${apiVariableName(expression.apiName)}, [${args}]${signal})`;
    }
    case "ApproveExpression": {
      const signal = context.signalName ? `, { signal: ${context.signalName} }` : "";
      return `await sam.approve(${JSON.stringify(expression.message)}, ${generateExpression(expression.value, context)}${signal})`;
    }
    case "CallExpression": {
      if (
        expression.callee.type === "Identifier" &&
        expression.callee.name === "file"
      ) {
        const pathArg = expression.arguments[0];
        if (!pathArg) {
          throw new Error("Builtin 'file' expects one argument.");
        }
        return `await sam.file(${generateExpression(pathArg, context)})`;
      }

      const callee = generateExpression(expression.callee, context);

      return generateFlowFunctionCall(
        callee,
        expression.arguments,
        context,
      );
    }

    case "ArrayExpression": {
      const elements = expression.elements
        .map((el) => generateExpression(el, context))
        .join(", ");
      return `[${elements}]`;
    }
    default:
      throw new Error(`Unsupported expression type: ${expression}`);
  }
}

function generateFlowFunctionCall(
  flowName: string,
  args: ExpressionNode[],
  context: GenerateContext,
): string {
  const argsCode = args
    .map((arg) => generateExpression(arg, context))
    .join(", ");

  const isFlowCall = context.flowNames.has(flowName);
  return isFlowCall
    ? `(await ${flowName}(${argsCode}))`
    : `${flowName}(${argsCode})`;
}
