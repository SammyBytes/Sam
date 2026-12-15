/**
 * Copies the canonical Tree-sitter queries from the grammar into the language
 * directory Zed reads at runtime.
 *
 * @remarks
 * The grammar repository is the source of truth so `tree-sitter query` and
 * `tree-sitter test` use the same files Zed ships. Run this after editing a
 * query; `extension.test.ts` fails when the copies drift.
 */
import { copyFileSync } from "node:fs";
import { join } from "node:path";
import { QUERY_FILES } from "./queries";

const extensionDir = join(import.meta.dir, "..");
const grammarQueries = join(extensionDir, "tree-sitter-sam", "queries");
const languageDir = join(extensionDir, "languages", "sam");

for (const file of QUERY_FILES) {
  copyFileSync(join(grammarQueries, file), join(languageDir, file));
}

console.log(`Synced ${QUERY_FILES.length} queries into languages/sam.`);
