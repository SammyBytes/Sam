import type { Token } from "../../../lexer/tokens";
import type { McpNode } from "../../ast";
import { spanFrom } from "../../span";
import type { IParserContext } from "../../types";
import { checkMcp, type McpValues } from "./rules";
import { mcpError, readEnv, readString, readStringList, readTools } from "./values";

/** How each property of an `mcp` declaration is read. */
const READERS = {
  command: readString,
  args: readStringList,
  url: readString,
  token: readEnv,
  env: readStringList,
  tools: readTools,
};

/** Parses `mcp Name { ... }`: an MCP server and the tools a program may use from it. */
export function parseMcp(context: IParserContext): McpNode {
  const start = context.advance(); // the contextual word `mcp`
  const name = context.consume("IDENTIFIER", "Expected mcp server name");
  context.consume("LBRACE", "Expected '{' after mcp server name");
  const values = parseProperties(context, name.value);
  const end = context.consume("RBRACE", "Expected '}' after mcp properties");
  checkMcp(name.value, name, values);
  return {
    type: "McpDeclaration",
    name: name.value,
    ...values,
    args: values.args ?? [],
    env: values.env ?? [],
    tools: values.tools!,
    span: spanFrom(start, end),
    nameSpan: spanFrom(name),
  };
}

function parseProperties(context: IParserContext, server: string): McpValues {
  const values: Record<string, unknown> = {};
  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const key = readKey(context, server, values);
    context.consume("COLON", `Expected ':' after '${key.value}'`);
    values[key.value] = READERS[key.value as keyof typeof READERS](context, server, key);
    if (context.peek().type === "COMMA") context.advance();
  }
  return values as McpValues;
}

function readKey(context: IParserContext, server: string, seen: Record<string, unknown>): Token {
  const key = context.advance();
  if (!Object.hasOwn(READERS, key.value)) {
    mcpError(server, key, `Unknown property '${key.value}'. Expected one of: ${Object.keys(READERS).join(", ")}.`);
  }
  if (Object.hasOwn(seen, key.value)) mcpError(server, key, `Duplicate property '${key.value}'.`);
  return key;
}
