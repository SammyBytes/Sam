import { semanticError } from "@sam-lang/diagnostics";
import type { ApiNode, TypeAnnotation } from "../ast";

/** `{name}` segments of an api path, in order. */
export function placeholders(path: string): string[] {
  return [...path.matchAll(/\{([^{}]*)\}/g)].map((match) => match[1]!);
}

/** Checks one `api` against the schemas the program declares. */
export function validateApi(api: ApiNode, schemas: ReadonlySet<string>): void {
  const fail = (reason: string): never => semanticError(`SemanticError: api '${api.name}' ${reason}`);
  validateAddress(api, fail);
  validateParameters(api, fail);

  if (api.returns !== undefined && !schemas.has(api.returns)) fail(`returns an undeclared schema '${api.returns}'.`);
  if (api.body !== undefined && api.method === "GET") fail("cannot send a 'body' with GET.");
  if (api.tokenHeader !== undefined && api.token === undefined) fail("has 'token_header' without 'token'.");
}

type Fail = (reason: string) => never;

function validateAddress({ baseUrl, path }: ApiNode, fail: Fail): void {
  if (baseUrl.type === "StringLiteral" && !isSafeBase(baseUrl.value)) {
    fail("needs an 'https' base_url; 'http' is accepted only for localhost and 127.0.0.1.");
  }
  if (!path.startsWith("/") || path.startsWith("//")) fail("needs a 'path' that starts with a single '/'.");
  if (/[{}]/.test(path.replace(/\{[^{}]*\}/g, ""))) fail("has an unmatched '{' or '}' in its path.");
}

/** Whether a base URL may carry data: https, or http on this machine. */
function isSafeBase(value: string): boolean {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  if (url.username || url.password || url.search || url.hash) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname));
}

function validateParameters(api: ApiNode, fail: Fail): void {
  const params = new Map(api.params.map((param) => [param.name, param.type]));
  if (params.size !== api.params.length) fail("declares the same parameter twice.");

  const used = new Set(placeholders(api.path));
  for (const name of used) {
    const type = params.get(name) ?? fail(`has '{${name}}' in its path but no parameter with that name.`);
    if (!fitsInPath(type)) fail(`cannot put '${name}' in its path: only string and number fit.`);
  }
  if (api.body !== undefined) {
    if (!params.has(api.body)) fail(`sends '${api.body}' as its body but has no parameter with that name.`);
    used.add(api.body);
  }
  const unused = api.params.find((param) => !used.has(param.name));
  if (unused) fail(`never sends its parameter '${unused.name}': use it in 'path' or 'body'.`);
}

function fitsInPath(type: TypeAnnotation): boolean {
  return type.kind === "EnumType" || (type.kind === "BaseType" && (type.name === "string" || type.name === "number"));
}
