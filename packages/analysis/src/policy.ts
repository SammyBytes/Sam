import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { CONFIG_FILE } from "./config";

export interface PolicyWatch {
  /** Remembers every `sam.toml` as it is now; the function returned gives one written, added or removed since. */
  during(): () => string | undefined;
  /** The first such change any of those functions found. */
  changed(): string | undefined;
}

/**
 * Watches every `sam.toml` that can apply to a program: in its folder and each one above, present or not.
 *
 * @remarks
 * Only what happens between `during()` and its function counts, so a person may edit the file while a run
 * waits for them.
 */
export function watchPolicy(startDir: string): PolicyWatch {
  const paths: string[] = [];
  for (let directory = resolve(startDir); ; directory = dirname(directory)) {
    paths.push(join(directory, CONFIG_FILE));
    if (dirname(directory) === directory) break;
  }
  const read = (path: string): string | undefined => {
    try {
      return readFileSync(path, "utf8");
    } catch {
      return undefined;
    }
  };
  let first: string | undefined;
  return {
    during() {
      const before = paths.map(read);
      return () => {
        const found = paths.find((path, index) => read(path) !== before[index]);
        first ??= found;
        return found;
      };
    },
    changed: () => first,
  };
}
