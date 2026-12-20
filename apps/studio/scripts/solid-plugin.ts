import { transform } from "@solidjs/compiler";
import type { BunPlugin } from "bun";

/**
 * Bun plugin that compiles Solid 2.0 JSX with the official native compiler.
 *
 * `babel-preset-solid` is not an option: its stable line is 1.x, and the 2.0
 * release candidate emits event handlers the 2.0 runtime does not dispatch.
 */
export function solid(): BunPlugin {
  return {
    name: "solid-2-compiler",
    setup(build) {
      build.onLoad({ filter: /\.[jt]sx$/ }, async ({ path }) => {
        const source = await Bun.file(path).text();
        const { code } = transform(source, {
          filename: path,
          generate: "dom",
          hydratable: false,
        });
        return { contents: code, loader: path.endsWith("tsx") ? "ts" : "js" };
      });
    },
  };
}
