// The keys a person writes in the prototype: saved to a `.env` file, and only ever reported by name.

import { chmod } from "node:fs/promises";

const NAME = /^[A-Z][A-Z0-9_]*$/;
const SAVABLE = /_(API_KEY|BASE_URL|MODEL)$/;

export type EnvApi = { GET: (req: Request) => Promise<Response>; POST: (req: Request) => Promise<Response> };

/** `inherited` are the variables the process already had before anything was saved. */
export function envApi(options: { file: string; port: number; inherited: ReadonlySet<string> }): EnvApi {
  const { file, port, inherited } = options;
  const lines = async (): Promise<string[]> => ((await Bun.file(file).exists()) ? (await Bun.file(file).text()).split("\n").filter(Boolean) : []);
  const nameOf = (line: string) => line.split("=")[0]!.trim();
  /** Only this page, on this machine: no other site may read or write the variables. */
  const ours = (req: Request) => [`localhost:${port}`, `127.0.0.1:${port}`].includes(req.headers.get("host") ?? "");
  const refuse = (text: string, status: number) => new Response(text, { status });

  return {
    // answers which names are defined, never their values
    async GET(req) {
      if (!ours(req)) return refuse("No", 403);
      const saved = new Set((await lines()).map(nameOf));
      const set: Record<string, "env" | "file"> = {};
      for (const name of (new URL(req.url).searchParams.get("names") ?? "").split(",")) {
        if (!NAME.test(name)) continue;
        if (saved.has(name)) set[name] = "file";
        else if (inherited.has(name)) set[name] = "env";
      }
      return Response.json({ file, set });
    },
    async POST(req) {
      if (!ours(req) || req.headers.get("origin") !== `http://${req.headers.get("host")}`) return refuse("No", 403);
      const body = (await req.json().catch(() => null)) as { name?: unknown; value?: unknown } | null;
      const { name, value } = body ?? {};
      if (typeof name !== "string" || !NAME.test(name) || !SAVABLE.test(name)) return refuse("Ese nombre no se puede guardar.", 400);
      if (typeof value !== "string" || !value || /['\r\n]/.test(value)) return refuse("El valor no puede llevar comillas simples ni saltos de línea.", 400);
      const kept = (await lines()).filter((line) => nameOf(line) !== name);
      await Bun.write(file, [...kept, `${name}='${value}'`, ""].join("\n"), { mode: 0o600 });
      await chmod(file, 0o600);
      return new Response(null, { status: 204 });
    },
  };
}
