import { syntaxError } from "@sam-lang/diagnostics";
import type { Token } from "../../../lexer/tokens";
import type { ExpressionNode, McpCallExpressionNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";

/** `server.tool(` or `server.tool<Schema>(`, when `server` is a declared `mcp`. */
export function isMcpCall(context: IParserContext, object: ExpressionNode): boolean {
  const next = context.peek().type;
  return object.type === "Identifier" && context.mcpServers.has(object.name) && (next === "LPAREN" || next === "LESS_THAN");
}

export function parseMcpCall(context: IParserContext, server: { name: string }, tool: Token, parseValue: () => ExpressionNode): McpCallExpressionNode {
  const call: McpCallExpressionNode = { type: "McpCallExpression", server: server.name, tool: tool.value, arguments: [], toolSpan: spanFrom(tool) };
  if (context.peek().type === "LESS_THAN") {
    context.advance();
    call.schema = context.consume("IDENTIFIER", "Expected a schema name after '<'").value;
    context.consume("GREATER_THAN", "Expected '>' after the schema name");
  }
  context.consume("LPAREN", `Expected '(' after '${server.name}.${tool.value}'`);
  const seen = new Set<string>();
  while (context.peek().type !== "RPAREN") {
    parseArgument(context, call, seen, parseValue);
    if (context.peek().type !== "COMMA") break;
    context.advance();
  }
  const end = context.consume("RPAREN", "Expected ')' after the arguments");
  return { ...call, span: spanFrom(tool, end) };
}

/** `name: value`. `approve` belongs to Sam, not to the tool. */
function parseArgument(context: IParserContext, call: McpCallExpressionNode, seen: Set<string>, parseValue: () => ExpressionNode): void {
  const name = context.advance();
  if (!/^[A-Za-z_]\w*$/.test(name.value)) syntaxError(`SyntaxError: The arguments of '${call.server}.${call.tool}' are named, as 'name: value', at line ${name.line}.`);
  context.consume("COLON", `The arguments of '${call.server}.${call.tool}' are named, as 'name: value'`);
  if (seen.has(name.value)) syntaxError(`SyntaxError: Duplicate argument '${name.value}' at line ${name.line}.`);
  seen.add(name.value);
  if (name.value !== "approve") return void call.arguments.push({ name: name.value, value: parseValue() });

  const value = context.advance();
  if (value.type !== "BOOLEAN" || value.value !== "true") syntaxError(`SyntaxError: 'approve' only takes 'true', at line ${value.line}.`);
  call.approve = true;
}
