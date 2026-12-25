/**
 * Guard for refactors: what the compiler makes of every program in the
 * repository. A change here is a change of behavior; update the snapshot only
 * when that is the intent (`bun test golden --update-snapshots`).
 */
import { describe, expect, test } from "bun:test";
import { Glob } from "bun";
import { dirname, resolve } from "node:path";
import { analyze } from "./analyzer";
import { generateCode } from "./codegen";
import { tokenize } from "./lexer";
import { Parser } from "./parser";

const ROOT = resolve(import.meta.dir, "../../..");
const FILES = ["examples/**/*.sb", "ci/**/*.sb"].flatMap((pattern) => [...new Glob(pattern).scanSync(ROOT)]).sort();

function outcome(source: string, directory: string): unknown {
  try {
    const program = new Parser(tokenize(source)).parse();
    const code = generateCode(program, { sourceDir: directory, instrument: true });
    // the tree is large, so only its hash is kept; the generated code is readable in the diff
    const tree = new Bun.CryptoHasher("sha256").update(JSON.stringify(program)).digest("hex");
    return { tree, diagnostics: analyze(program), code: code.replaceAll(JSON.stringify(directory).slice(1, -1), "<dir>") };
  } catch (error) {
    return { error: error instanceof Error ? error.message : String(error) };
  }
}

describe("golden programs", () => {
  test("there is a corpus", () => {
    expect(FILES.length).toBeGreaterThan(10);
  });

  test.each(FILES.map((file) => [file.replaceAll("\\", "/")]))("%s", async (file) => {
    const path = resolve(ROOT, file);
    // the same text on every platform
    const source = (await Bun.file(path).text()).replaceAll("\r\n", "\n");

    expect(outcome(source, dirname(path))).toMatchSnapshot();
  });
});
