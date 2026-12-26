/** The rules one server has to follow by itself. */

import type { Token } from "../../../lexer/tokens";
import type { McpNode } from "../../ast";
import { mcpError } from "./values";

export type McpValues = Partial<Pick<McpNode, "command" | "args" | "url" | "token" | "env" | "tools">>;
type Fail = (reason: string) => never;

const VARIABLE_NAME = /^[A-Za-z_]\w*$/;

export function checkMcp(server: string, at: Token, values: McpValues): void {
  const fail: Fail = (reason) => mcpError(server, at, reason);
  checkTransport(values, fail);
  if (values.url !== undefined) checkUrl(values.url, fail);
  checkVariables(values, fail);
  checkTools(values, fail);
}

function checkTransport({ command, url, args, env, token }: McpValues, fail: Fail): void {
  if ((command === undefined) === (url === undefined)) fail("Needs exactly one of 'command' or 'url'.");
  if (command === undefined && args !== undefined) fail("'args' needs 'command'.");
  if (command === undefined && env !== undefined) fail("'env' needs 'command'.");
  if (url === undefined && token !== undefined) fail("'token' needs 'url'.");
}

/** The url is printed by `sam plan`, so it may not carry a password. */
function checkUrl(url: string, fail: Fail): void {
  if (!URL.canParse(url)) fail("'url' is not a valid URL.");
  const { protocol, hostname, username, password } = new URL(url);
  const local = protocol === "http:" && hostname === "localhost";
  if (protocol !== "https:" && !local) fail("'url' must use https, or http only for localhost.");
  if (username !== "" || password !== "") fail("'url' cannot carry a user or password. Use 'token'.");
}

function checkVariables({ env, token }: McpValues, fail: Fail): void {
  if (env?.some((name) => !VARIABLE_NAME.test(name))) fail("'env' takes variable names only, never values.");
  if (token !== undefined && !VARIABLE_NAME.test(token)) fail("'token' must be env() with a variable name.");
}

function checkTools({ tools = [] }: McpValues, fail: Fail): void {
  if (tools.length === 0) fail("'tools' is required and lists at least one tool.");
  const seen = new Set<string>();
  for (const { name } of tools) {
    if (seen.has(name)) fail(`Duplicate tool '${name}'.`);
    seen.add(name);
  }
}
