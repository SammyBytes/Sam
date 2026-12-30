import { semanticError } from "@sam-lang/diagnostics";
import { STORE_LIMITS, STORE_PROVIDERS, type StoreProvider } from "@sam-lang/spec";
import type { Token } from "../../lexer/tokens";
import type { StoreNode } from "../ast";
import { spanFrom } from "../span";
import type { IParserContext } from "../types";

/** Every property name accepted inside a `store` declaration. */
export const STORE_PROPERTIES = ["provider", "schema", "keep", "path", "encryption_key"] as const;

type Property = (typeof STORE_PROPERTIES)[number];

/**
 * Parses records a flow keeps between runs.
 *
 * @example
 * ```sb
 * store History {
 *   provider: sqlite,
 *   schema: Result,
 *   keep: 500
 * }
 * ```
 */
export function parseStore(context: IParserContext): StoreNode {
  const start = context.advance(); // the contextual word `store`
  const name = context.consume("IDENTIFIER", "Expected store name");
  context.consume("LBRACE", "Expected '{' after store name");

  const fail = (reason: string): never => semanticError(`ValidationError in store '${name.value}' (line ${name.line}): ${reason}`);
  const values = new Map<Property, Token>();
  while (!context.isAtEnd() && context.peek().type !== "RBRACE") {
    // `schema` and `provider` are keywords, so the name is read as it stands
    const key = context.advance();
    const property = key.value as Property;
    if (key.value === "unique") fail("'unique' goes on the field in the schema: `id: string unique`.");
    if (!STORE_PROPERTIES.includes(property)) fail(`Unknown property '${key.value}'. Expected one of: ${STORE_PROPERTIES.join(", ")}.`);
    if (values.has(property)) fail(`Duplicate property '${key.value}'.`);
    context.consume("COLON", `Expected ':' after '${key.value}'`);
    if (context.peek().type === "ENV") {
      context.advance();
      context.consume("LPAREN", "Expected '(' after 'env'");
      const variable = context.consume("STRING", "Expected environment variable name inside 'env()'");
      context.consume("RPAREN", "Expected ')' after environment variable name");
      values.set(property, { ...variable, type: "ENV" });
    } else {
      values.set(property, context.advance());
    }
    if (context.peek().type === "COMMA") context.advance();
  }
  const end = context.consume("RBRACE", "Expected '}' after store properties");

  const word = (property: Property): string | undefined => {
    const value = values.get(property);
    if (value && value.type !== "IDENTIFIER") fail(`'${property}' must be a name.`);
    return value?.value;
  };

  const provider = word("provider") ?? fail("'provider' is required.");
  if (!STORE_PROVIDERS.includes(provider as StoreProvider)) fail(`'provider' must be one of ${STORE_PROVIDERS.join(", ")}.`);

  const kept = values.get("keep");
  const keep = kept ? Number(kept.value) : undefined;
  if (kept && (kept.type !== "NUMBER" || !Number.isInteger(keep) || keep! < 1 || keep! > STORE_LIMITS.keep)) {
    fail(`'keep' must be a whole number from 1 to ${STORE_LIMITS.keep}.`);
  }
  if (provider === "sqlite" && keep === undefined) fail("'keep' is required with sqlite, so the file cannot grow without limit.");

  const path = values.get("path");
  if (path && path.type !== "STRING") fail("'path' must be a string.");
  if (path && provider !== "sqlite") fail("'path' only applies to sqlite.");
  if (path && !isInsideProject(path.value)) fail("'path' must be a relative path inside the project.");

  if (path && !path.value.endsWith(".db")) fail("'path' must end in '.db'.");

  const key = values.get("encryption_key");
  if (key && key.type !== "ENV") fail("'encryption_key' must be env(), so the key is never written in the program.");
  if (key && !/^[A-Z_][A-Z0-9_]*$/i.test(key.value)) fail("'encryption_key' names an invalid variable.");

  return {
    type: "StoreDeclaration",
    name: name.value,
    provider: provider as StoreProvider,
    schema: word("schema") ?? fail("'schema' is required."),
    ...(keep === undefined ? {} : { keep }),
    ...(path ? { path: path.value } : {}),
    ...(key ? { keyEnv: key.value } : {}),
    span: spanFrom(start, end),
    nameSpan: spanFrom(name),
  };
}

function isInsideProject(path: string): boolean {
  return path !== "" && !/^([\\/]|[A-Za-z]:)/.test(path) && !path.split(/[\\/]/).includes("..");
}
