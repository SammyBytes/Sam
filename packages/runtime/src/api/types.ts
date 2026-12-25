import type { ApiMethod } from "@sam-lang/spec";
import type z from "zod";

/** One `api` declaration as the generated program hands it over. */
export interface ApiDefinition {
  name: string;
  method: ApiMethod;
  baseUrl: string;
  path: string;
  /** Parameter names, in the order `call` passes its arguments. */
  params: readonly string[];
  body?: string;
  /** Present when the program declares a token; empty when its variable is unset. */
  token?: string;
  tokenHeader?: string;
  returns?: z.ZodTypeAny;
  timeoutMs: number;
  retries: number;
  idempotencyHeader?: string;
  maxCalls: number;
}

export type ApiErrorCode =
  | "API_CONFIG_ERROR"
  | "API_HOST_NOT_ALLOWED"
  | "API_REQUEST_INVALID"
  | "API_HTTP_ERROR"
  | "API_RESPONSE_INVALID"
  | "API_CALL_LIMIT"
  | "APPROVAL_DENIED"
  | "TIMEOUT_ERROR";

/** A failed call. It never carries a request or response body. */
export interface ApiError {
  code: ApiErrorCode;
  apiName: string;
  status?: number;
  message: string;
}

/** What a run reports about one `call`. Never bodies, values or headers. */
export interface ApiCallRecord {
  api: string;
  method: ApiMethod;
  ok: boolean;
  status?: number;
  durationMs: number;
}
