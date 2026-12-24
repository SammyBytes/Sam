// bun apps/website/playground/build.ts
import { resolve } from "node:path";

const packages = resolve(import.meta.dir, "../../../packages");
const out = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "sam.ts")],
  target: "browser",
  minify: true,
  format: "iife",
  plugins: [{
    name: "workspace",
    setup: (build) => build.onResolve({ filter: /^@sam-lang\// }, ({ path }) => ({ path: `${packages}/${path.split("/")[1]}/src/index.ts` })),
  }],
});
if (!out.success) throw new AggregateError(out.logs);
await Bun.write(resolve(import.meta.dir, "../prototype/sam.js"), out.outputs[0]!);
