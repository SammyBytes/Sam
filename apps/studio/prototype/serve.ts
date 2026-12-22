// `bun prototype/serve.ts` from apps/studio (its bunfig compiles the Solid JSX).
import { chmod } from "node:fs/promises";
import { join } from "node:path";
import index from "./index.html";

const PORT = 1430;
const ENV_FILE = join(process.env.SAM_ENV_DIR ?? import.meta.dir, ".env");
const NAME = /^[A-Z][A-Z0-9_]*$/;
/** Variables that were already there before this server saved anything. */
const inherited = new Set(Object.keys(process.env).filter((k) => process.env[k]));

async function fileLines(): Promise<string[]> {
  const file = Bun.file(ENV_FILE);
  return (await file.exists()) ? (await file.text()).split("\n").filter(Boolean) : [];
}
const nameOf = (line: string) => line.split("=")[0]!.trim();
/** Only this page, on this machine: no other site may read or write the variables. */
const ours = (req: Request) => [`localhost:${PORT}`, `127.0.0.1:${PORT}`].includes(req.headers.get("host") ?? "");

const server = Bun.serve({
  port: PORT,
  hostname: "localhost",
  development: true,
  routes: {
    "/api/env": {
      // answers which names are defined, never their values
      GET: async (req) => {
        if (!ours(req)) return new Response("No", { status: 403 });
        const saved = new Set((await fileLines()).map(nameOf));
        const set: Record<string, "env" | "file"> = {};
        for (const name of (new URL(req.url).searchParams.get("names") ?? "").split(",")) {
          if (!NAME.test(name)) continue;
          if (saved.has(name)) set[name] = "file";
          else if (inherited.has(name)) set[name] = "env";
        }
        return Response.json({ file: ENV_FILE, set });
      },
      POST: async (req) => {
        if (!ours(req) || req.headers.get("origin") !== `http://${req.headers.get("host")}`) return new Response("No", { status: 403 });
        const { name, value } = (await req.json()) as { name?: unknown; value?: unknown };
        if (typeof name !== "string" || !NAME.test(name) || !/_(API_KEY|BASE_URL|MODEL)$/.test(name)) return new Response("Ese nombre no se puede guardar.", { status: 400 });
        if (typeof value !== "string" || !value || /['\r\n]/.test(value)) return new Response("El valor no puede llevar comillas simples ni saltos de línea.", { status: 400 });
        const lines = (await fileLines()).filter((line) => nameOf(line) !== name);
        await Bun.write(ENV_FILE, [...lines, `${name}='${value}'`, ""].join("\n"), { mode: 0o600 });
        await chmod(ENV_FILE, 0o600);
        return new Response(null, { status: 204 });
      },
    },
    "/*": index,
  },
});
console.log(`Prototype: ${server.url}`);
