/** Reads the value of each `mcp` property. Errors never repeat a value: it may be a secret. */

import { semanticError } from "@sam-lang/diagnostics";
import type { Token } from "../../../lexer/tokens";
import type { McpTool } from "../../ast";
import type { IParserContext } from "../../types";

/** One error style for everything wrong inside an `mcp` declaration. */
export function mcpError(server: string, at: Token, reason: string): never {
  semanticError(`ValidationError in mcp '${server}' (line ${at.line}): ${reason}`);
}

/** Any word, keywords included: a server chooses the names of its tools. */
export function isWord(token: Token | undefined): boolean {
  return token !== undefined && token.type !== "STRING" && /^[A-Za-z_]\w*$/.test(token.value);
}

export function readString(context: IParserContext, server: string, key: Token): string {
  const token = context.advance();
  if (token.type !== "STRING") mcpError(server, token, `'${key.value}' must be a string.`);
  return token.value;
}

export function readStringList(context: IParserContext, server: string, key: Token): string[] {
  return readList(context, server, key, () => readString(context, server, key));
}

/** `env("NAME")`, kept as the name. */
export function readEnv(context: IParserContext, server: string, key: Token): string {
  const token = context.advance();
  if (token.type !== "ENV") mcpError(server, token, `'${key.value}' must be env("NAME"), never the value itself.`);
  context.consume("LPAREN", "Expected '(' after 'env'");
  const variable = readString(context, server, key);
  context.consume("RPAREN", "Expected ')' after environment variable name");
  return variable;
}

export function readTools(context: IParserContext, server: string, key: Token): McpTool[] {
  return readList(context, server, key, () => readTool(context, server));
}

function readTool(context: IParserContext, server: string): McpTool {
  // `mut` marks a tool only when another name follows, so a tool can be called `mut`
  const mutates = context.peek().value === "mut" && isWord(context.peekNext());
  if (mutates) context.advance();
  const token = context.advance();
  refuseWildcard(server, token);
  if (!isWord(token)) mcpError(server, token, "Expected a tool name in 'tools'.");
  return { name: token.value, mutates };
}

function readList<T>(context: IParserContext, server: string, key: Token, item: () => T): T[] {
  const open = context.advance();
  if (open.type !== "LBRACKET") mcpError(server, open, `'${key.value}' must be a list.`);
  const items: T[] = [];
  while (!context.isAtEnd() && context.peek().type !== "RBRACKET") {
    items.push(item());
    if (context.peek().type !== "COMMA") break;
    context.advance();
  }
  const close = context.advance();
  refuseWildcard(server, close);
  if (close.type !== "RBRACKET") mcpError(server, close, `Expected ',' or ']' in '${key.value}'.`);
  return items;
}

function refuseWildcard(server: string, token: Token): void {
  if (token.type === "STAR") mcpError(server, token, "Wildcard '*' is not allowed: name each tool.");
}
