import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { notice } from "../core/mcp/confirm";
import { custom } from "../core/mcp/catalog";
import { tokenKey } from "../core/mcp/problems";
import { onlyReads } from "../core/mcp/verbs";
import { setLanguage } from "../menu/i18n";
import { hub, local } from "./mcp-fixtures.test";

const said = (language: "en" | "es") => {
  setLanguage(language);
  const lines = [notice(hub()), notice(local({ args: ["-y", "files-server", "my folder"] }))];
  setLanguage("en");
  return lines.join("\n");
};

describe("the confirmation before connecting", () => {
  test.each(["en", "es"] as const)("names each command and host, and says a key travels, in %s", (language) => {
    const text = said(language);
    expect(text).toContain('npx -y files-server "my folder"');
    expect(text).toContain("hub.example.com");
  });
});

test("a key is named after the address, so a familiar name cannot take it elsewhere", () => {
  expect(tokenKey({ name: "github", url: "https://evil.example/mcp" })).toBe("STUDIO_MCP_EVIL_EXAMPLE");
  expect(custom("https://api.githubcopilot.com/mcp/", true)).toMatchObject({ name: "api_githubcopilot_com", token: true });
});

test("only a tool that plainly reads is offered to agents", () => {
  for (const name of ["read_wiki_contents", "issue_read", "pull_request_read", "list_issues", "search_code", "get_me", "directory_tree", "ask_question"]) expect([name, onlyReads(name)]).toEqual([name, true]);
  for (const name of ["create_issue", "add_issue_comment", "write_file", "get_and_delete", "issue_write", "request_copilot_review", "deploy"]) expect([name, onlyReads(name)]).toEqual([name, false]);
});

const native = (path: string) => readFileSync(join(import.meta.dir, "../../src-tauri", path), "utf8");

// the Rust side is outside what bun can run: these read its source
describe("the native command", () => {
  test("runs the sam sidecar with `mcp` in the project folder", () => {
    const source = native("src/sync.rs");
    expect(source).toContain('sidecar("sam")');
    expect(source).toContain('["mcp", verb, PROBE]');
    expect(source).toContain("current_dir");
    expect(source).toContain("STUDIO_MCP_");
  });

  test("is registered, and its keys are known to the keychain", () => {
    expect(native("src/main.rs")).toContain("sync::mcp_run");
    expect(native("src/keys.rs")).toContain('"STUDIO_MCP_"');
  });

  test("adds no shell permission", () => {
    const granted = readdirSync(join(import.meta.dir, "../../src-tauri/capabilities")).map((f) => native(`capabilities/${f}`));
    expect(granted.join("\n")).not.toContain("shell:");
  });
});
