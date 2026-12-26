import { combineSignals } from "../engine/httpExecutor";
import { protectSecrets } from "../engine/secrets";
import { err, type Result } from "../result";
import { apiError, buildRequest, type ApiRequest } from "./request";
import { readResponse } from "./response";
import type { ApiCallRecord, ApiDefinition, ApiError } from "./types";

const RETRYABLE = new Set([429, 502, 503, 504]);
const MAX_BACKOFF_MS = 10_000;

export interface ApiClientOptions {
  allowedHosts?: readonly string[];
  sleep?: (ms: number) => Promise<void>;
  onCall?: (record: ApiCallRecord) => void;
  /** Told before a call is sent again. */
  onRetry?: (api: ApiDefinition, attempt: number, reason: string) => Promise<void>;
  /** Asked before every call that is not a `GET`. */
  confirm?: (api: ApiDefinition, request: ApiRequest, signal?: AbortSignal) => Promise<boolean>;
}

/** Registers the token so no agent or check inherits it, before anything runs. */
export function defineApi(definition: ApiDefinition): ApiDefinition {
  protectSecrets([definition.token]);
  return definition;
}

export type ApiCall = (api: ApiDefinition, args: readonly unknown[], options?: { signal?: AbortSignal }) => Promise<Result<unknown, ApiError>>;

interface Sent {
  status?: number;
  result: Result<unknown, ApiError>;
}

/** The `call` of one run: it counts against each api's `max_calls`. */
export function createApiClient({ allowedHosts, onCall, onRetry, confirm, sleep = (ms) => Bun.sleep(ms) }: ApiClientOptions = {}): ApiCall {
  const made = new Map<string, number>();

  return async (api, args, options) => {
    const count = (made.get(api.name) ?? 0) + 1;
    if (count > api.maxCalls) return err(apiError(api, "API_CALL_LIMIT", `reached its limit of ${api.maxCalls} calls in one run.`));
    made.set(api.name, count);

    const request = buildRequest(api, args, allowedHosts);
    if (!request.ok) return request;
    if (confirm && api.method !== "GET" && !(await confirm(api, request.value, options?.signal))) {
      return err(apiError(api, "APPROVAL_DENIED", "was not approved; nothing was sent."));
    }
    // one key per call, so a retry cannot be taken for a new request
    if (api.idempotencyHeader) request.value.headers[api.idempotencyHeader] = crypto.randomUUID();

    const started = Date.now();
    const retried = async (attempt: number, reason: string) => onRetry?.(api, attempt, reason);
    const sent = await send(api, request.value, sleep, retried, options?.signal);
    onCall?.({
      api: api.name,
      method: api.method,
      ok: sent.result.ok,
      ...(sent.status === undefined ? {} : { status: sent.status }),
      durationMs: Date.now() - started,
    });
    return sent.result;
  };
}

async function send(
  api: ApiDefinition,
  request: ApiRequest,
  sleep: (ms: number) => Promise<void>,
  retried: (attempt: number, reason: string) => Promise<void>,
  signal?: AbortSignal,
): Promise<Sent> {
  const repeatable = api.method === "GET" || api.idempotencyHeader !== undefined;
  const retries = repeatable ? api.retries : 0;

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) return { result: err(apiError(api, "API_HTTP_ERROR", "was cancelled.")) };
    const last = attempt >= retries;
    const timeout = AbortSignal.timeout(api.timeoutMs);
    try {
      const response = await fetch(request.url, {
        method: api.method,
        headers: request.headers,
        body: request.body,
        // a redirect could carry the token to another host
        redirect: "manual",
        signal: combineSignals([signal, timeout]),
      });
      if (response.ok) return { status: response.status, result: await readAnswer(api, response) };

      await response.body?.cancel();
      if (last || !RETRYABLE.has(response.status)) {
        return { status: response.status, result: err(apiError(api, "API_HTTP_ERROR", `answered HTTP ${response.status}.`, response.status)) };
      }
      await retried(attempt + 1, `HTTP ${response.status}`);
      await pause(sleep, backoffMs(attempt, response.headers.get("retry-after")), signal);
    } catch {
      if (signal?.aborted) return { result: err(apiError(api, "API_HTTP_ERROR", "was cancelled.")) };
      if (last) {
        return { result: err(timeout.aborted ? apiError(api, "TIMEOUT_ERROR", `did not answer in ${api.timeoutMs}ms.`) : apiError(api, "API_HTTP_ERROR", "could not be reached.")) };
      }
      await retried(attempt + 1, timeout.aborted ? "no answer in time" : "could not be reached");
      await pause(sleep, backoffMs(attempt, null), signal);
    }
  }
}

/** The server already answered, so a broken body must not read as "not sent". */
async function readAnswer(api: ApiDefinition, response: Response): Promise<Result<unknown, ApiError>> {
  try {
    return await readResponse(api, response);
  } catch {
    const message = `answered HTTP ${response.status}, but its body could not be read. The request may have been applied.`;
    return err(apiError(api, "API_RESPONSE_INVALID", message, response.status));
  }
}

/** Waits for a retry, or less if the run is cancelled. */
async function pause(sleep: (ms: number) => Promise<void>, ms: number, signal?: AbortSignal): Promise<void> {
  if (!signal) return sleep(ms);
  if (signal.aborted) return;
  let wake = () => {};
  const cancelled = new Promise<void>((resolve) => (wake = resolve));
  signal.addEventListener("abort", wake, { once: true });
  await Promise.race([sleep(ms), cancelled]);
  signal.removeEventListener("abort", wake);
}

function backoffMs(attempt: number, retryAfter: string | null): number {
  const asked = Number(retryAfter) * 1000;
  const wait = retryAfter && Number.isFinite(asked) ? asked : 500 * 2 ** attempt;
  return Math.min(wait, MAX_BACKOFF_MS);
}
