import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { syncNotice } from "../core/mcp/confirm";
import { syncMcp } from "../core/mcp/sync";
import { emptyFlow } from "../core/presets";
import { toSb } from "../core/sb";
import { setLanguage } from "../menu/i18n";
import { hub, local, withServers } from "./mcp-fixtures.test";

const flow = withServers(emptyFlow(), hub(), local({ args: ["-y", "files-server", "my folder"] }));

const notice = (language: "en" | "es") => {
  setLanguage(language);
  const lines = syncNotice(flow);
  setLanguage("en");
  return lines.join("\n");
};

describe("the confirmation before syncing", () => {
  test.each(["en", "es"] as const)("names each command, host and key in %s", (language) => {
    const text = notice(language);
    expect(text).toContain('npx -y files-server "my folder"');
    expect(text).toContain("hub.example.com");
    expect(text).toContain("STUDIO_MCP_HUB");
  });

  test("is written in each language", () => {
    expect(notice("es")).not.toBe(notice("en"));
  });

  test("leaves out a server with a problem", () => {
    const lines = syncNotice(withServers(emptyFlow(), local({ tools: [] }), hub()));
    expect(lines.join("\n")).not.toContain("npx");
  });
});

type Call = { command: string; args: Record<string, unknown> };

/** Stands in for the native side while `work` runs, and returns what it was asked. */
async function invoked(work: () => Promise<unknown>): Promise<Call[]> {
  const calls: Call[] = [];
  const global = globalThis as { window?: any };
  const before = global.window;
  global.window = { ...before, __TAURI_INTERNALS__: { invoke: async (command: string, args: Record<string, unknown>) => (calls.push({ command, args }), "ok") } };
  try {
    await work();
  } finally {
    global.window = before;
  }
  return calls;
}

describe("syncing", () => {
  test("hands the native side the file and only the names of the keys", async () => {
    const calls = await invoked(() => syncMcp("/project", "demo", flow, true));
    expect(calls).toEqual([{ command: "sync_mcp", args: { folder: "/project", name: "demo", flow: JSON.stringify(flow, null, 2), sb: toSb(flow, { git: true }), keys: ["STUDIO_MCP_HUB"] } }]);
  });
});

const native = (path: string) => readFileSync(join(import.meta.dir, "../../src-tauri", path), "utf8");

// the Rust side is outside what bun can run: these read its source
describe("the native sync command", () => {
  test("runs the sam sidecar with `mcp sync` in the project folder", () => {
    const source = native("src/sync.rs");
    expect(source).toContain('sidecar("sam")');
    expect(source).toMatch(/"mcp",\s*"sync"/);
    expect(source).toContain("current_dir");
    expect(source).toContain("STUDIO_MCP_");
  });

  test("is registered, and its keys are known to the keychain", () => {
    expect(native("src/main.rs")).toContain("sync::sync_mcp");
    expect(native("src/keys.rs")).toContain('"STUDIO_MCP_"');
  });

  test("adds no shell permission", () => {
    const granted = readdirSync(join(import.meta.dir, "../../src-tauri/capabilities")).map((f) => native(`capabilities/${f}`));
    expect(granted.join("\n")).not.toContain("shell:");
  });
});
