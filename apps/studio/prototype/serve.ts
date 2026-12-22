// `bun prototype/serve.ts` from apps/studio (its bunfig compiles the Solid JSX).
import index from "./index.html";

const server = Bun.serve({ port: 1430, development: true, routes: { "/*": index } });
console.log(`Prototype: ${server.url}`);
