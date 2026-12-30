import { solid } from "./solid-plugin";

const result = await Bun.build({
  entrypoints: ["./index.html", "./editor.html", "./sbpanel.html"],
  outdir: "./dist",
  plugins: [solid()],
  target: "browser",
  minify: true,
  define: { "process.env.NODE_ENV": '"production"' },
});

for (const log of result.logs) console.error(String(log));
if (!result.success) process.exit(1);
