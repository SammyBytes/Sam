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
import { buildSemanticModel } from "./semantics";

const ROOT = resolve(import.meta.dir, "../../..");
const FILES = ["examples/**/*.sb", "ci/**/*.sb", "packages/compiler/src/fixtures/*.sb"].flatMap((pattern) => [...new Glob(pattern).scanSync(ROOT)]).sort();

function outcome(source: string, directory: string): unknown {
  try {
    const program = new Parser(tokenize(source)).parse();
    const code = generateCode(program, { sourceDir: directory, instrument: true });
    // these trees are large, so only their hashes are kept; the generated code is readable in the diff
    const hash = (value: unknown) => new Bun.CryptoHasher("sha256").update(JSON.stringify(value)).digest("hex");
    return { tree: hash(program), model: hash(buildSemanticModel(program)), diagnostics: analyze(program), plain: hash(generateCode(program, { sourceDir: "." })), code: code.replaceAll(JSON.stringify(directory).slice(1, -1), "<dir>") };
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
