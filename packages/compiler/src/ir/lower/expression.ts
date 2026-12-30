import type { ExpressionNode } from "../../parser/ast";
import type { Expr } from "../model";
import { nodeFor, type LowerContext } from "./context";

export function lowerExpression(expression: ExpressionNode, context: LowerContext): Expr {
  const lower = (child: ExpressionNode) => lowerExpression(child, context);
  const { cancel } = context;

  switch (expression.type) {
    case "Literal":
      return { op: "literal", value: expression.value };
    case "Identifier":
      return { op: "name", name: expression.name };
    case "TemplateLiteral":
      return { op: "template", chunks: expression.quasis.map((quasi) => quasi.value), values: expression.expressions.map(lower) };
    case "MemberExpression":
      return { op: "member", object: lower(expression.object), property: expression.property };
    case "BinaryExpression":
      return { op: "binary", operator: expression.operator, left: lower(expression.left), right: lower(expression.right) };
    case "UnaryExpression":
      return { op: "unary", operator: expression.operator, argument: lower(expression.argument) };
    case "ArrayExpression":
      return { op: "list", items: expression.elements.map(lower) };
    case "UseExpression": {
      const schema = expression.variant === "safe" ? expression.schema : undefined;
      const reads = expression.reads?.map(({ store, field }) => `${store}.${field}`);
      return { op: "agent", agent: expression.agentName, input: lower(expression.inputPrompt), schema, reads, cancel, node: nodeFor(context, expression) };
    }
    case "CheckExpression":
      return { op: "check", check: expression.checkName, cancel, node: nodeFor(context, expression) };
    case "McpCallExpression":
      return {
        op: "mcp",
        server: expression.server,
        tool: expression.tool,
        args: expression.arguments.map(({ name, value }) => ({ name, value: lower(value) })),
        approve: expression.approve,
        schema: expression.schema,
        cancel,
      };
    case "ApiCallExpression":
      return { op: "api", api: expression.apiName, args: expression.arguments.map(lower), cancel };
    case "StoreCallExpression":
      return {
        op: "store",
        store: expression.store,
        operation: expression.operation,
        record: expression.record && lower(expression.record),
        fields: expression.fields.map(({ name, value }) => ({ name, value: lower(value) })),
        limit: expression.limit,
        cancel,
      };
    case "ApproveExpression":
      return { op: "approve", message: expression.message, value: lower(expression.value), cancel };
    case "PublishExpression":
      return { op: "publish", vcs: expression.vcsName, title: lower(expression.title), body: lower(expression.body), cancel };
    case "CallExpression":
      return lowerCall(expression, context);
    default:
      throw new Error(`Unsupported expression type: ${expression.type}`);
  }
}

/** `file(...)` is a builtin, a flow name calls that flow, anything else is left as written. */
function lowerCall(expression: Extract<ExpressionNode, { type: "CallExpression" }>, context: LowerContext): Expr {
  const { callee } = expression;
  const args = expression.arguments.map((argument) => lowerExpression(argument, context));

  if (callee.type === "Identifier" && callee.name === "file") {
    const [path] = args;
    if (!path) throw new Error("Builtin 'file' expects one argument.");
    return { op: "readFile", path };
  }
  if (callee.type === "Identifier" && context.flowNames.has(callee.name)) {
    return { op: "callFlow", flow: callee.name, args };
  }
  return { op: "call", callee: lowerExpression(callee, context), args };
}
