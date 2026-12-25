// Builds the playground: Studio's editor as it runs in a browser (no AI is called there).
import { rm } from "node:fs/promises";
import { resolve } from "node:path";
import { solid } from "../../studio/scripts/solid-plugin";

const out = resolve(import.meta.dir, "../public/studio");
await rm(out, { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: [resolve(import.meta.dir, "../../studio/editor.html")],
  outdir: out,
  plugins: [solid()],
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});
if (!result.success) throw new AggregateError(result.logs);
