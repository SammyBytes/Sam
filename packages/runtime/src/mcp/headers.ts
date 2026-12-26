/**
 * The stateless revision asks a client to repeat some arguments as headers, where the tool's schema says
 * `x-mcp-header`, so that a gateway can route a call without reading its body.
 */
import { isObject, type Json } from "./types";

export interface HeaderParam {
  header: string;
  /** The chain of `properties` that leads to the argument. */
  path: string[];
}

const TOKEN = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const PRIMITIVES = ["string", "integer", "boolean"];

/** The annotations of a schema, or `undefined` when one is invalid and the tool must be left out. */
export function headerParams(inputSchema: Json): HeaderParam[] | undefined {
  const found: HeaderParam[] = [];
  const valid = collect(inputSchema, [], found);
  const names = new Set(found.map(({ header }) => header.toLowerCase()));
  return valid && names.size === found.length && annotations(inputSchema) === found.length ? found : undefined;
}

/** Only a chain of `properties` may carry an annotation. */
function collect(schema: Json, path: string[], found: HeaderParam[]): boolean {
  const properties = isObject(schema.properties) ? schema.properties : {};
  return Object.entries(properties).every(([name, property]) => {
    if (!isObject(property)) return true;
    const header = property["x-mcp-header"];
    if (header !== undefined) {
      if (typeof header !== "string" || !TOKEN.test(header) || !PRIMITIVES.includes(String(property.type))) return false;
      found.push({ header, path: [...path, name] });
    }
    return collect(property, [...path, name], found);
  });
}

/** How many annotations the schema has anywhere, to catch one in a place where it is not allowed. */
function annotations(value: unknown): number {
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + annotations(item), 0);
  if (!isObject(value)) return 0;
  const own = "x-mcp-header" in value ? 1 : 0;
  return Object.values(value).reduce<number>((sum, item) => sum + annotations(item), own);
}

export function paramHeaders(params: readonly HeaderParam[], args: Json): Record<string, string> {
  return Object.fromEntries(
    params.flatMap(({ header, path }) => {
      const value = path.reduce<unknown>((at, key) => (isObject(at) ? at[key] : undefined), args);
      // absent, null and anything that is not a primitive are left to the body
      const text = typeof value === "string" || typeof value === "boolean" || Number.isSafeInteger(value) ? String(value) : undefined;
      return text === undefined ? [] : [[`mcp-param-${header}`, headerValue(text)]];
    }),
  );
}

/** As it is when a header can carry it, in the protocol's base64 wrapping otherwise. */
export function headerValue(text: string): string {
  const plain = /^[\t\x20-\x7e]*$/.test(text) && text.trim() === text && !(text.startsWith("=?base64?") && text.endsWith("?="));
  return plain ? text : `=?base64?${Buffer.from(text, "utf8").toString("base64")}?=`;
}
