// Builds the playground: Studio's editor as it runs in a browser (no AI is called there).
import { cp, rm } from "node:fs/promises";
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

// What installed apps and the install script read from this same address: the update on offer and the icon. They are
// kept in `updates/`, because this folder is made anew on every build.
await cp(resolve(import.meta.dir, "../updates"), out, { recursive: true });
