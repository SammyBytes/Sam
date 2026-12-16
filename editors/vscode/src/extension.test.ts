import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  CONFIGURATION_SECTION,
  DEFAULT_SERVER_PATH,
  SERVER_ARGS,
  SERVER_PATH_SETTING,
  resolveServerPath,
} from "./config";

const DIR = join(import.meta.dir, "..");

function readJson<T>(name: string): T {
  return JSON.parse(readFileSync(join(DIR, name), "utf8")) as T;
}

interface Manifest {
  name: string;
  displayName: string;
  version: string;
  publisher: string;
  engines: { vscode: string };
  main: string;
  activationEvents: string[];
  contributes: {
    languages: Array<{
      id: string;
      extensions: string[];
      configuration: string;
    }>;
    grammars: Array<{ language: string; scopeName: string; path: string }>;
    configuration: {
      properties: Record<string, { type: string; default: string }>;
    };
  };
  scripts: Record<string, string>;
  dependencies: Record<string, string>;
}

describe("server path resolution", () => {
  test("uses sam by default when the setting is absent or blank", () => {
    expect(resolveServerPath(undefined)).toBe(DEFAULT_SERVER_PATH);
    expect(resolveServerPath("")).toBe(DEFAULT_SERVER_PATH);
    expect(resolveServerPath("   ")).toBe(DEFAULT_SERVER_PATH);
  });

  test("trims configured paths and keeps absolute or relative values", () => {
    expect(resolveServerPath("  /opt/sam  ")).toBe("/opt/sam");
    expect(resolveServerPath("./bin/sam")).toBe("./bin/sam");
    expect(resolveServerPath("C:\\tools\\sam.exe")).toBe(
      "C:\\tools\\sam.exe",
    );
  });

  test("starts the server with the lsp subcommand", () => {
    expect(SERVER_ARGS).toEqual(["lsp"]);
    expect(CONFIGURATION_SECTION).toBe("sam");
    expect(SERVER_PATH_SETTING).toBe("serverPath");
  });
});

describe("extension manifest", () => {
  const manifest = readJson<Manifest>("package.json");

  test("identifies the extension and its VS Code floor", () => {
    expect(manifest.name).toBe("sam-vscode");
    expect(manifest.displayName).toBe("Sam");
    expect(manifest.publisher).toBe("sam-lang");
    expect(manifest.version).toBe("0.11.0");
    expect(manifest.engines.vscode).toBe("^1.91.0");
    expect(manifest.main).toBe("./dist/extension.js");
    expect(manifest.activationEvents).toContain("onLanguage:sam");
  });

  test("contributes the sam language, grammar and configuration", () => {
    expect(manifest.contributes.languages).toEqual([
      {
        id: "sam",
        aliases: ["Sam"],
        extensions: [".sb"],
        configuration: "./language-configuration.json",
      },
    ]);
    expect(manifest.contributes.grammars).toEqual([
      {
        language: "sam",
        scopeName: "source.sam",
        path: "./syntaxes/sam.tmLanguage.json",
      },
    ]);
    expect(manifest.contributes.configuration.properties).toEqual({
      "sam.serverPath": {
        type: "string",
        default: "sam",
        markdownDescription:
          "Path to the Sam executable used to start `sam lsp`. Defaults to `sam` on `PATH`. Relative paths resolve from the first workspace folder.",
      },
    });
  });

  test("references files that exist", () => {
    const language = manifest.contributes.languages[0];
    const grammar = manifest.contributes.grammars[0];
    expect(language).toBeDefined();
    expect(grammar).toBeDefined();

    const grammarJson = readJson<{ scopeName: string; fileTypes: string[] }>(
      join("syntaxes", "sam.tmLanguage.json"),
    );
    expect(grammarJson.scopeName).toBe("source.sam");
    expect(grammarJson.fileTypes).toEqual(["sb"]);

    const languageConfiguration = readJson<{
      comments: { lineComment: string };
    }>("language-configuration.json");
    expect(languageConfiguration.comments.lineComment).toBe("//");
  });

  test("builds a bundled CommonJS extension with an external vscode module", () => {
    expect(manifest.scripts.build).toContain("--format cjs");
    expect(manifest.scripts.build).toContain("--external vscode");
    expect(manifest.dependencies["vscode-languageclient"]).toBe("^12.0.0");
  });
});
