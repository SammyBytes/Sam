/** A made-up members service for `reminder.sb`. It listens on this machine only. */
import { timingSafeEqual } from "node:crypto";

const MEMBER = { id: "m-1", name: "Ana Example", email: "ana@example.com" };

type Member = typeof MEMBER;

interface Options {
  token: string;
  port: number;
  log?: (line: string) => void;
}

export function startServer({ token, port, log = console.log }: Options) {
  const reminders: Member[] = [];
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port,
    maxRequestBodySize: 16 * 1024,
    async fetch(request) {
      const { pathname } = new URL(request.url);
      const response = authorised(request, token) ? await route(request, pathname, reminders) : failure(401);
      log(`${request.method} ${pathname} ${response.status}`);
      return response;
    },
  });
  return { url: `http://127.0.0.1:${server.port}`, reminders, stop: () => server.stop(true) };
}

function authorised(request: Request, token: string): boolean {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${token}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function route(request: Request, pathname: string, reminders: Member[]): Promise<Response> {
  if (request.method === "GET" && pathname === `/members/${MEMBER.id}`) return readMember();
  if (request.method === "POST" && pathname === `/members/${MEMBER.id}/reminders`) return addReminder(request, reminders);
  return failure(404);
}

function readMember(): Response {
  return Response.json(MEMBER);
}

async function addReminder(request: Request, reminders: Member[]): Promise<Response> {
  const body: unknown = await request.json().catch(() => undefined);
  if (!isMember(body) || body.id !== MEMBER.id) return failure(400);
  reminders.push({ id: body.id, name: body.name, email: body.email });
  return Response.json({ id: `r-${reminders.length}`, sentTo: body.email }, { status: 201 });
}

function isMember(value: unknown): value is Member {
  if (typeof value !== "object" || value === null) return false;
  const fields = value as Record<string, unknown>;
  return ["id", "name", "email"].every((name) => typeof fields[name] === "string");
}

function failure(status: number): Response {
  return new Response(null, { status });
}

if (import.meta.main) {
  const token = process.env.API_TOKEN;
  if (!token) {
    console.error("Set API_TOKEN to the token the flow will send.");
    process.exit(1);
  }
  console.log(`Listening on ${startServer({ token, port: Number(process.env.API_PORT ?? 4180) }).url}`);
}
