import { describe, expect, test } from "bun:test";
import { Parser, tokenize, type ProgramNode } from "@sam-lang/compiler";
import { isDiagnosticError } from "@sam-lang/diagnostics";
import { completionAt } from "./completion";
import type { CompletionList, Position } from "./protocol";

function cursorAt(textWithMarker: string): {
  text: string;
  position: Position;
} {
  const index = textWithMarker.indexOf("|");
  if (index === -1) throw new Error("Missing cursor marker");
  const before = textWithMarker.slice(0, index);
  const line = before.split("\n").length - 1;
  const lineStart = before.lastIndexOf("\n") + 1;
  return {
    text: textWithMarker.slice(0, index) + textWithMarker.slice(index + 1),
    position: { line, character: index - lineStart },
  };
}

function programFor(text: string): ProgramNode | null {
  try {
    return new Parser(tokenize(text)).parseOnly();
  } catch (error) {
    if (isDiagnosticError(error)) return null;
    throw error;
  }
}

function complete(textWithMarker: string): CompletionList {
  const { text, position } = cursorAt(textWithMarker);
  return completionAt(text, position, programFor(text));
}

function labels(list: CompletionList): string[] {
  return list.items.map((item) => item.label);
}

describe("completionAt", () => {
  test("suggests top-level declarations and filters by prefix", () => {
    expect(labels(complete("|"))).toEqual(
      expect.arrayContaining([
        "agent",
        "check",
        "edition",
        "flow",
        "forge",
        "provider",
        "sandbox",
        "schema",
        "vcs",
      ]),
    );
    expect(labels(complete("ag|"))).toEqual(["agent"]);
  });

  test("suggests properties inside an agent", () => {
    const list = complete("agent Reviewer {\n  |\n}");
    expect(labels(list)).toEqual(
      expect.arrayContaining([
        "runner",
        "workspace",
        "model",
        "capabilities",
        "permissions",
      ]),
    );
    expect(list.items[0]?.textEdit?.range.end.character).toBe(2);
  });

  test("suggests agent enum values", () => {
    expect(labels(complete("agent Reviewer {\n  runner: |\n}")).sort()).toEqual([
      "antigravity",
      "claude",
      "mock",
      "opencode",
    ]);
    expect(
      labels(complete("agent Reviewer {\n  permission_mode: |\n}")),
    ).toEqual(
      expect.arrayContaining([
        "acceptEdits",
        "bypassPermissions",
        "plan",
      ]),
    );
  });

  test("suggests declared capability names inside the list", () => {
    const list = complete(`
      agent Reviewer {
        runner: mock,
        capabilities: [Wo|]
      }

      vcs Worktree {
        provider: git
      }
    `);
    expect(labels(list)).toEqual(["Worktree"]);
  });

  test("suggests declared schemas inside a use type argument", () => {
    const text = `
      schema PatchResult {
        summary: string
      }

      agent Fixer {
        runner: mock,
        workspace: "."
      }

      flow Repair() {
        let fix = use Fixer<|>("fix")
        return fix
      }
    `;
    expect(labels(complete(text))).toEqual(["PatchResult"]);
  });

  test("suggests visible flow bindings and parameters", () => {
    const text = `
      schema PatchResult {
        summary: string
      }

      agent Fixer {
        runner: mock,
        workspace: "."
      }

      flow Repair(task: string) {
        let fix = use Fixer<PatchResult>("fix")
        |
        return fix
      }
    `;
    expect(labels(complete(text))).toEqual(
      expect.arrayContaining(["fix", "task"]),
    );
  });

  test("suggests capability properties and provider values", () => {
    expect(labels(complete("vcs Review {\n  |\n}"))).toEqual(
      expect.arrayContaining([
        "base",
        "draft",
        "keep",
        "mode",
        "provider",
        "publish",
        "root",
        "verify",
      ]),
    );
    expect(labels(complete("vcs Review {\n  provider: |\n}"))).toEqual(["git", "directory"]);
    expect(labels(complete("forge Origin {\n  provider: |\n}"))).toEqual([
      "github",
    ]);
  });

  test("suggests capability enum values", () => {
    expect(labels(complete("vcs Review {\n  mode: |\n}")).sort()).toEqual([
      "in-place",
      "worktree",
    ]);
    expect(labels(complete("vcs Review {\n  publish: |\n}")).sort()).toEqual([
      "commit",
      "none",
      "pr",
      "push",
    ]);
    expect(labels(complete("vcs Review {\n  keep: |\n}")).sort()).toEqual([
      "always",
      "never",
      "on-success",
    ]);
    expect(labels(complete("forge Origin {\n  auth: |\n}")).sort()).toEqual([
      "app",
      "auto",
      "none",
      "token",
    ]);
  });

  test("suggests agents and checks inside a flow", () => {
    const text = `
      agent Fixer {
        runner: mock
      }

      check Tests {
        run: "bun test",
        cwd: "."
      }

      flow Main() {
        use |
      }
    `;
    expect(labels(complete(text))).toEqual(["Fixer"]);

    const checkText = `
      check Tests {
        run: "bun test",
        cwd: "."
      }

      flow Main() {
        check |
      }
    `;
    expect(labels(complete(checkText))).toEqual(["Tests"]);
  });

  test("suggests primitive and declared types in a schema field", () => {
    const text = `
      schema Target {
        id: string
      }

      schema Review {
        target: |
      }
    `;
    expect(labels(complete(text)).sort()).toEqual([
      "Review",
      "Target",
      "boolean",
      "number",
      "string",
    ]);
  });

  test("falls back to declared names when the source does not parse", () => {
    const text = `
      agent Fixer {
        runner: mock,
        capabilities: [|
      }

      vcs Worktree {
        provider: git
      }
    `;
    expect(labels(complete(text))).toEqual(["Worktree"]);
  });
});

describe("completion for api, call and approve", () => {
  const at = (text: string) => {
    const offset = text.indexOf("|");
    const source = text.slice(0, offset) + text.slice(offset + 1);
    const before = text.slice(0, offset).split("\n");
    return labels(completionAt(source, { line: before.length - 1, character: before.at(-1)!.length }, programFor(source)));
  };
  const API = 'schema Claim { id: string }\napi Get() { method: "GET", base_url: "https://x.example", path: "/c" }\n';

  test("offers api properties, methods, schemas and names to call", () => {
    expect(at("api Get() {\n  |\n}")).toContain("idempotency_header");
    expect(at("api Get() {\n  method: |\n}")).toContain("POST");
    expect(at("schema Claim { id: string }\napi Get() {\n  returns: |\n}")).toContain("Claim");
    expect(at(`${API}flow main() { let r = call | }`)).toContain("Get");
    // while the document does not parse yet
    expect(at(`${API}flow main() { let r = call |`)).toContain("Get");
    expect(at("ap|")).toContain("api");
    expect(at(`${API}flow main() { | }`)).toEqual(expect.arrayContaining(["call", "approve"]));
  });
});
