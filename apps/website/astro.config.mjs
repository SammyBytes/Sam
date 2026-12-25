import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";

const packages = fileURLToPath(new URL("../../packages/", import.meta.url));

// GitHub Pages serves the site under the repository's name.
export default defineConfig({
  site: "https://sammybytes.github.io",
  base: "/Sam",
  trailingSlash: "always",
  vite: {
    // the playground runs the compiler's own parser, straight from its source
    resolve: { alias: [{ find: /^@sam-lang\/(.+)$/, replacement: `${packages}$1/src/index.ts` }] },
  },
});
