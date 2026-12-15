import { describe, expect, test } from "bun:test";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { QUERY_FILES } from "./scripts/queries";

const DIR = import.meta.dir;
const GRAMMAR_DIR = join(DIR, "tree-sitter-sam");
const LANGUAGE_DIR = join(DIR, "languages", "sam");

interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  schema_version: number;
  repository: string;
  grammars: Record<
    string,
    { repository: string; rev: string; path?: string }
  >;
  language_servers: Record<
    string,
    { name: string; languages: string[] }
  >;
}

interface LanguageConfig {
  name: string;
  grammar: string;
  path_suffixes: string[];
  line_comments: string[];
  tab_size: number;
}

function readToml<T>(path: string): T {
  return Bun.TOML.parse(readFileSync(path, "utf8")) as T;
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

describe("Zed extension manifest", () => {
  const manifest = readToml<ExtensionManifest>(join(DIR, "extension.toml"));

  test("identifies the extension and its schema version", () => {
    expect(manifest.id).toBe("sam");
    expect(manifest.name).toBe("Sam");
    expect(manifest.version).toBe("0.1.0");
    expect(manifest.schema_version).toBe(1);
    expect(manifest.repository).toContain("SammyBytes/Sam");
  });

  test("registers the tree-sitter grammar from the Sam repository", () => {
    expect(manifest.grammars.sam).toEqual({
      repository: "https://github.com/SammyBytes/Sam",
      rev: "main",
      path: "editors/zed/tree-sitter-sam",
    });
  });

  test("registers sam lsp for the Sam language", () => {
    expect(manifest.language_servers.sam).toEqual({
      name: "sam",
      languages: ["Sam"],
    });
  });
});

describe("Zed language configuration", () => {
  const config = readToml<LanguageConfig>(join(LANGUAGE_DIR, "config.toml"));

  test("maps .sb files to the Sam grammar with two-space indentation", () => {
    expect(config).toEqual({
      name: "Sam",
      grammar: "sam",
      path_suffixes: ["sb"],
      line_comments: ["// "],
      tab_size: 2,
    });
  });
});

describe("Tree-sitter grammar", () => {
  const grammar = readFileSync(join(GRAMMAR_DIR, "grammar.js"), "utf8");
  const pkg = readJson<{
    name: string;
    "tree-sitter": Array<{
      scope: string;
      "file-types": string[];
      highlights: string;
      brackets: string;
      indents: string;
      outline: string;
    }>;
  }>(join(GRAMMAR_DIR, "package.json"));

  test("declares the sam grammar and its scope", () => {
    expect(pkg.name).toBe("tree-sitter-sam");
    expect(pkg["tree-sitter"][0]?.scope).toBe("source.sam");
    expect(pkg["tree-sitter"][0]?.["file-types"]).toEqual(["sb"]);
    expect(grammar).toContain('name: "sam"');
  });

  test("covers every top-level declaration", () => {
    for (const declaration of [
      "edition",
      "schema",
      "agent",
      "provider",
      "flow",
      "check",
      "capability",
    ]) {
      expect(grammar).toContain(declaration);
    }
    for (const keyword of [
      "let",
      "if",
      "else",
      "for",
      "in",
      "return",
      "yield",
      "break",
      "continue",
      "stop",
      "loop",
      "use",
      "unsafe",
    ]) {
      expect(grammar).toContain(`"${keyword}"`);
    }
  });

  test("ships a generated parser and a corpus", () => {
    expect(existsSync(join(GRAMMAR_DIR, "src", "parser.c"))).toBe(true);
    expect(
      readFileSync(join(GRAMMAR_DIR, "src", "parser.c"), "utf8"),
    ).toContain("tree_sitter_sam");
    expect(existsSync(join(GRAMMAR_DIR, "test", "corpus", "sam.txt"))).toBe(
      true,
    );
  });
});

describe("Zed queries", () => {
  test("language queries match the canonical grammar queries", () => {
    for (const file of QUERY_FILES) {
      const canonical = readFileSync(
        join(GRAMMAR_DIR, "queries", file),
        "utf8",
      );
      const shipped = readFileSync(join(LANGUAGE_DIR, file), "utf8");
      expect(shipped).toBe(canonical);
    }
  });

  test("every query file is present and non-empty", () => {
    for (const file of QUERY_FILES) {
      expect(
        readFileSync(join(GRAMMAR_DIR, "queries", file), "utf8").trim().length,
      ).toBeGreaterThan(0);
    }
  });
});

describe("Zed extension source", () => {
  const source = readFileSync(join(DIR, "src", "lib.rs"), "utf8");

  test("starts sam lsp through the worktree PATH", () => {
    expect(source).toContain("language_server_command");
    expect(source).toContain('worktree.which("sam")');
    expect(source).toContain('"lsp"');
    expect(source).toContain("worktree.shell_env()");
    expect(source).toContain("register_extension!");
  });
});
