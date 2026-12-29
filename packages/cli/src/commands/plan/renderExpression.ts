import type { ExpressionNode } from "@sam-lang/compiler";

/**
 * Renders an expression as short source-like text for `sam plan`.
 *
 * @remarks
 * This is a display helper, not a parser or a formatter. It is lossy: it does
 * not preserve every escape, comment or optional parenthesis, and it is only
 * used for conditions and loop bounds in the plan. Prompts use
 * {@link staticString} because they must be either exact or marked dynamic.
 *
 * @param node - Expression from the parsed flow.
 * @returns A compact, deterministic rendering.
 */
export function renderExpression(node: ExpressionNode): string {
  switch (node.type) {
    case "Identifier":
      return node.name;
    case "Literal":
      return typeof node.value === "string"
        ? JSON.stringify(node.value)
        : String(node.value);
    case "TemplateLiteral": {
      let text = "`";
      node.quasis.forEach((quasi, index) => {
        text += quasi.value;
        const expression = node.expressions[index];
        if (expression) text += `\${${renderExpression(expression)}}`;
      });
      return `${text}\``;
    }
    case "BinaryExpression":
      return `${renderExpression(node.left)} ${node.operator} ${renderExpression(node.right)}`;
    case "UnaryExpression":
      return `!${renderExpression(node.argument)}`;
    case "MemberExpression":
      return `${renderExpression(node.object)}.${node.property}`;
    case "CallExpression":
      return `${renderExpression(node.callee)}(${node.arguments.map(renderExpression).join(", ")})`;
    case "ArrayExpression":
      return `[${node.elements.map(renderExpression).join(", ")}]`;
    case "UseExpression": {
      const unsafe = node.variant === "unsafe" ? "unsafe " : "";
      const schema = node.schema === undefined ? "" : `<${node.schema}>`;
      return `use ${unsafe}${node.agentName}${schema}(${renderExpression(node.inputPrompt)})`;
    }
    case "CheckExpression":
      return `check ${node.checkName}`;
    case "ApproveExpression":
      return `approve ${JSON.stringify(node.message)} (${renderExpression(node.value)})`;
    case "PublishExpression":
      return `publish ${node.vcsName}(${renderExpression(node.title)}, ${renderExpression(node.body)})`;
    case "McpCallExpression":
      return `${node.server}.${node.tool}(${node.arguments.map((item) => `${item.name}: ${renderExpression(item.value)}`).join(", ")})`;
    case "StoreCallExpression": {
      const named = node.fields.map((field) => `${field.name}: ${renderExpression(field.value)}`);
      const first = node.record ? [renderExpression(node.record)] : node.limit === undefined ? [] : [String(node.limit)];
      return `${node.store}.${node.operation}(${[...first, ...named].join(", ")})`;
    }
    case "ApiCallExpression":
      return `call ${node.apiName}(${node.arguments.map(renderExpression).join(", ")})`;
    case "LoopExpression":
      return `loop with { max_rounds: ${renderExpression(node.maxRounds)} }`;
    case "ForStatement":
      return `for ${node.iterator} in ${renderExpression(node.iterable)}`;
  }
}

/**
 * Resolves a prompt that can be known without running the program.
 *
 * @remarks
 * Literals and templates built only from literals are exact. Anything that
 * depends on a flow parameter, an agent result or a builtin returns `null`, and
 * the plan labels the prompt as dynamic instead of inventing a value.
 *
 * @param node - Prompt expression.
 * @returns The exact prompt, or `null` when it depends on execution.
 */
export function staticString(node: ExpressionNode): string | null {
  switch (node.type) {
    case "Literal":
      return String(node.value);
    case "TemplateLiteral": {
      let text = "";
      for (let index = 0; index < node.quasis.length; index++) {
        text += node.quasis[index]!.value;
        const expression = node.expressions[index];
        if (!expression) continue;
        const value = staticString(expression);
        if (value === null) return null;
        text += value;
      }
      return text;
    }
    default:
      return null;
  }
}
