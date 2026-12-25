import type { WebhookConfig } from "@sam-lang/analysis";
import type { FlowNode } from "@sam-lang/compiler";
import { isAuthentic, isBearer } from "./auth";
import type { Approvals } from "./approvals";
import type { Dispatcher, Refusal } from "./dispatcher";
import { toArgs } from "./params";
import type { Store } from "./store";

export interface Route {
  webhook: WebhookConfig;
  secret: string;
  flow: FlowNode;
}

export const MAX_BODY_BYTES = 1024 * 1024;

const REFUSALS: Record<Refusal, [number, string]> = {
  "queue-full": [429, "The queue is full."],
  "daily-limit": [429, "This webhook reached its daily limit."],
  stopping: [503, "The server is stopping."],
};

const reply = (status: number, body: unknown) => Response.json(body, { status });
const notFound = () => reply(404, { error: "Not found." });

/** Where a person answers, and the secret that lets them. */
export interface ApprovalRoutes {
  approvals: Approvals;
  secret: string;
}

/** `POST <webhook path>` queues a run; `GET /runs/<id>` reports it; `/approvals` answers questions. */
export function createHandler(routes: Map<string, Route>, dispatcher: Dispatcher, store: Store, person?: ApprovalRoutes) {
  return async (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname.startsWith("/runs/")) return status(pathname.slice("/runs/".length), request.headers);

    if (pathname === "/approvals" || pathname.startsWith("/approvals/")) return person ? answering(person, request, pathname) : notFound();

    const route = routes.get(pathname);
    if (!route || request.method !== "POST") return notFound();
    return receive(route, request);
  };

  async function receive(route: Route, request: Request): Promise<Response> {
    const body = await request.text();
    // before anything is parsed
    if (!isAuthentic(route.webhook, request.headers, body, route.secret)) return reply(401, { error: "Not authorized." });
    if (Buffer.byteLength(body) > MAX_BODY_BYTES) return reply(413, { error: "The body is over 1 MiB." });

    const converted = toArgs(route.flow, parseJson(body));
    if (!converted.ok) return reply(400, { error: converted.error });

    const key = dedupeKey(route.webhook, request.headers);
    const accepted = await dispatcher.submit(route.webhook.path, route.webhook, converted.args, key);
    if ("id" in accepted) return reply(202, { run: accepted.id });
    const [code, error] = REFUSALS[accepted.refused];
    return reply(code, { error });
  }

  /** Needs the secret of the webhook that started the run; otherwise it does not exist. */
  function status(id: string, headers: Headers): Response {
    const record = store.get(id);
    const route = record && routes.get(record.trigger);
    if (!record || !route || !isBearer(headers, route.secret)) return notFound();
    const { state, createdAt, exitCode, result } = record;
    return reply(200, { run: id, state, createdAt, exitCode, result });
  }
}

/** Without the secret there is nothing to see. */
async function answering({ approvals, secret }: ApprovalRoutes, request: Request, pathname: string): Promise<Response> {
  if (!isBearer(request.headers, secret)) return notFound();
  if (request.method === "GET" && pathname === "/approvals") return reply(200, { approvals: approvals.list() });
  if (request.method !== "POST") return notFound();

  const body = parseJson(await request.text()) as { approved?: unknown } | undefined;
  if (typeof body?.approved !== "boolean") return reply(400, { error: 'Send {"approved": true} or {"approved": false}.' });
  return approvals.decide(pathname.slice("/approvals/".length), body.approved) ? reply(200, { approved: body.approved }) : notFound();
}

/**
 * A signed event is known by its signature: whoever captured it can change
 * `Idempotency-Key`, which the signature does not cover.
 */
function dedupeKey(webhook: WebhookConfig, headers: Headers): string | undefined {
  if (webhook.auth === "hmac-sha256") return `signature:${headers.get(webhook.signatureHeader!)?.replace(/^sha256=/, "")}`;
  return headers.get("idempotency-key") ?? undefined;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
