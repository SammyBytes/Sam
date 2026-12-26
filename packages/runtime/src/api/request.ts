import { isSafeBaseUrl } from "@sam-lang/spec";
import { err, ok, type Result } from "../result";
import type { ApiDefinition, ApiError, ApiErrorCode } from "./types";

export interface ApiRequest {
  url: string;
  headers: Record<string, string>;
  body?: string;
}

export function apiError(api: ApiDefinition, code: ApiErrorCode, message: string, status?: number): ApiError {
  return { code, apiName: api.name, ...(status === undefined ? {} : { status }), message: `Api '${api.name}' ${message}` };
}

/**
 * Turns a call's arguments into a request, or says why it must not be sent.
 *
 * @param allowedHosts - `host` or `host:port` values a project permits; all when absent.
 */
export function buildRequest(api: ApiDefinition, args: readonly unknown[], allowedHosts?: readonly string[]): Result<ApiRequest, ApiError> {
  const values = new Map(api.params.map((name, index) => [name, args[index]]));
  const url = buildUrl(api, values, allowedHosts);
  if (!url.ok) return url;
  if (api.token === "") return err(apiError(api, "API_CONFIG_ERROR", "declares a token, but its variable is not set."));

  const headers: Record<string, string> = { accept: "application/json" };
  if (api.token) headers[api.tokenHeader ?? "authorization"] = api.tokenHeader ? api.token : `Bearer ${api.token}`;
  if (api.body === undefined) return ok({ url: url.value, headers });

  headers["content-type"] = "application/json";
  return ok({ url: url.value, headers, body: JSON.stringify(values.get(api.body)) });
}

function buildUrl(api: ApiDefinition, values: Map<string, unknown>, allowedHosts?: readonly string[]): Result<string, ApiError> {
  if (!isSafeBaseUrl(api.baseUrl)) {
    return err(apiError(api, "API_CONFIG_ERROR", "needs an https base_url (http only on this machine); check the variable it comes from."));
  }
  const host = new URL(api.baseUrl).host;
  if (allowedHosts && !isAllowed(api.baseUrl, allowedHosts)) {
    return err(apiError(api, "API_HOST_NOT_ALLOWED", `may not reach '${host}': it is not in [api] allowed_hosts.`));
  }

  let invalid: string | undefined;
  const path = api.path.replace(/\{([^{}]*)\}/g, (_, name: string) => {
    const segment = pathSegment(values.get(name));
    if (segment === undefined) invalid ??= name;
    return segment ?? "";
  });
  if (invalid) return err(apiError(api, "API_REQUEST_INVALID", `cannot put the value of '${invalid}' in its path.`));
  return ok(`${api.baseUrl.replace(/\/$/, "")}${path}`);
}

/** Entries are read like the URL's own host, so letter case and a default port do not matter. */
export function isAllowed(baseUrl: string, allowedHosts: readonly string[]): boolean {
  const { protocol, host } = new URL(baseUrl);
  return allowedHosts.some((entry) => URL.canParse(`${protocol}//${entry}`) && new URL(`${protocol}//${entry}`).host === host);
}

/** One encoded segment. Empty, `.` and `..` could change which resource is addressed. */
function pathSegment(value: unknown): string | undefined {
  const text = typeof value === "string" ? value : Number.isFinite(value) ? String(value) : "";
  // a lone surrogate cannot be encoded
  return text === "" || text === "." || text === ".." || !isWellFormed(text) ? undefined : encodeURIComponent(text);
}

function isWellFormed(text: string): boolean {
  return !/\p{Surrogate}/u.test(text);
}
