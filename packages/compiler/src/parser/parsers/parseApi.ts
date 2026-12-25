import { semanticError, syntaxError } from "@sam-lang/diagnostics";
import { API_DEFAULTS, API_METHODS, RETRY_LIMIT, type ApiMethod } from "@sam-lang/spec";
import type { Token } from "../../lexer/tokens";
import type { ApiNode, ApiValue } from "../ast";
import { parseDuration, resolveTimeoutMs } from "../duration";
import { spanFrom } from "../span";
import type { IParserContext } from "../types";
import { parseParams } from "./parseParams";

/** Every property name accepted inside an `api` declaration. */
export const API_PROPERTIES = [
  "method",
  "base_url",
  "path",
  "token",
  "token_header",
  "body",
  "returns",
  "timeout",
  "retries",
  "idempotency_header",
  "max_calls",
] as const;

type Property = (typeof API_PROPERTIES)[number];
type Values = Map<Property, { value: ApiValue; key: Token }>;

/**
 * Parses an HTTP call that Sam makes itself.
 *
 * @example
 * ```sb
 * api GetClaim(claimId: string) {
 *   method: "GET",
 *   base_url: env("CRM_URL"),
 *   path: "/claims/{claimId}",
 *   returns: Claim
 * }
 * ```
 */
export function parseApi(context: IParserContext): ApiNode {
  const start = context.advance(); // the contextual word `api`
  const name = context.consume("IDENTIFIER", "Expected api name");
  const params = parseParams(context, "api");
  context.consume("LBRACE", "Expected '{' after api parameters");
  const values = parseProperties(context, name.value);
  const end = context.consume("RBRACE", "Expected '}' after api properties");
  return { ...buildApi(name, values), params, span: spanFrom(start, end), nameSpan: spanFrom(name) };
}

function parseProperties(context: IParserContext, api: string): Values {
  const values: Values = new Map();
  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    const key = context.consume("IDENTIFIER", "Expected a property name inside 'api'");
    const property = key.value as Property;
    if (!API_PROPERTIES.includes(property)) fail(api, key, `Unknown property '${key.value}'. Expected one of: ${API_PROPERTIES.join(", ")}.`);
    if (values.has(property)) fail(api, key, `Duplicate property '${key.value}'.`);
    context.consume("COLON", `Expected ':' after '${key.value}'`);
    values.set(property, { key, value: parseValue(context) });
    if (context.peek().type === "COMMA") context.advance();
  }
  return values;
}

function parseValue(context: IParserContext): ApiValue {
  const token = context.advance();
  switch (token.type) {
    case "STRING":
      return { type: "StringLiteral", value: token.value };
    case "NUMBER":
      return { type: "NumberLiteral", value: Number(token.value) };
    case "DURATION":
      return { type: "DurationLiteral", value: parseDuration(token.value, token) };
    case "IDENTIFIER":
      return { type: "Identifier", value: token.value };
    case "ENV": {
      context.consume("LPAREN", "Expected '(' after 'env'");
      const variable = context.consume("STRING", "Expected environment variable name inside 'env()'");
      context.consume("RPAREN", "Expected ')' after environment variable name");
      return { type: "EnvLiteral", value: variable.value };
    }
    default:
      syntaxError(`SyntaxError: Unexpected token '${token.value}' at line ${token.line}, column ${token.column}. Expected a string, number, duration, name or env().`);
  }
}

function fail(api: string, at: Token, reason: string): never {
  semanticError(`ValidationError in api '${api}' (line ${at.line}): ${reason}`);
}

function buildApi(name: Token, values: Values): Omit<ApiNode, "params" | "span" | "nameSpan"> {
  const api = name.value;
  const read = reader(api, name, values);
  const method = read.text("method", true)!;
  if (!API_METHODS.includes(method as ApiMethod)) fail(api, name, `'method' must be one of ${API_METHODS.join(", ")}.`);

  return {
    type: "ApiDeclaration",
    name: api,
    method: method as ApiMethod,
    baseUrl: read.address("base_url"),
    path: read.text("path", true)!,
    token: read.environment("token"),
    tokenSpan: read.span("token"),
    tokenHeader: read.text("token_header"),
    body: read.word("body"),
    returns: read.word("returns"),
    timeoutMs: read.timeout() ?? API_DEFAULTS.timeoutMs,
    retries: read.count("retries", 0, RETRY_LIMIT) ?? API_DEFAULTS.retries,
    idempotencyHeader: read.text("idempotency_header"),
    maxCalls: read.count("max_calls", 1) ?? API_DEFAULTS.maxCalls,
  };
}

/** Typed access to the parsed properties, with one error style. */
function reader(api: string, name: Token, values: Values) {
  const get = (property: Property) => values.get(property);
  const expect = <T extends ApiValue["type"]>(property: Property, types: readonly T[], what: string) => {
    const found = get(property);
    if (!found) return undefined;
    if (!types.includes(found.value.type as T)) fail(api, found.key, `'${property}' must be ${what}.`);
    return found.value as Extract<ApiValue, { type: T }>;
  };
  const required = <T>(property: Property, value: T | undefined): T => value ?? fail(api, name, `'${property}' is required.`);

  return {
    text(property: Property, isRequired = false): string | undefined {
      const value = expect(property, ["StringLiteral"], "a string")?.value;
      return isRequired ? required(property, value) : value;
    },
    word: (property: Property) => expect(property, ["Identifier"], "a name")?.value,
    address: (property: Property) => required(property, expect(property, ["StringLiteral", "EnvLiteral"], "a string or env()")),
    /** A literal is kept so `lint/literal-secret` can report it. */
    environment: (property: Property) => expect(property, ["StringLiteral", "EnvLiteral"], "env()"),
    span(property: Property) {
      const found = get(property);
      return found ? spanFrom(found.key) : undefined;
    },
    timeout(): number | undefined {
      const found = get("timeout");
      return found ? resolveTimeoutMs(found.value, found.key, `in api '${api}'`) : undefined;
    },
    count(property: Property, min: number, max = Number.MAX_SAFE_INTEGER): number | undefined {
      const value = expect(property, ["NumberLiteral"], "a number")?.value;
      if (value !== undefined && (!Number.isInteger(value) || value < min || value > max)) {
        fail(api, get(property)!.key, `'${property}' must be a whole number from ${min}${max === Number.MAX_SAFE_INTEGER ? "" : ` to ${max}`}.`);
      }
      return value;
    },
  };
}
