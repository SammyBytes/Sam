// `bun prototype/serve.ts` from apps/studio (its bunfig compiles the Solid JSX).
import { join } from "node:path";
import index from "./index.html";
import menu from "./menu/index.html";
import { envApi } from "./server/env-api";

const PORT = 1430;
const file = join(process.env.SAM_ENV_DIR ?? import.meta.dir, ".env");
const inherited = new Set(Object.keys(process.env).filter((k) => process.env[k]));

const server = Bun.serve({
  port: PORT,
  hostname: "localhost",
  development: true,
  routes: { "/api/env": envApi({ file, port: PORT, inherited }), "/menu": menu, "/*": index },
});
console.log(`Prototype: ${server.url} (menu: ${server.url}menu)`);
