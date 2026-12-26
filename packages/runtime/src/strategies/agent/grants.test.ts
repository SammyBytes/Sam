import { CLAUDE_NEVER_TOOLS } from "@sam-lang/spec";
import { describe, expect, test } from "bun:test";
import type { AgentConfig } from "../../engine/agents/agentConfig";
import { AntigravityStrategy } from "./antigravityStrategy";
import { ClaudeStrategy } from "./claudeStrategy";
import { OpenCodeStrategy } from "./opencodeStrategy";

const agent = (runner: "claude" | "opencode" | "antigravity", extra: object = {}) => ({ name: "A", runner, workspace: ".", ...extra }) as AgentConfig;
const after = (args: string[], flag: string) => args.flatMap((arg, at) => (arg === flag ? [args[at + 1]] : []));

describe("what an agent is told about commands and the web", () => {
  test("claude is denied both unless granted, whatever the machine allows", () => {
    const plain = new ClaudeStrategy().buildArgs(agent("claude"), "hi");
    const granted = new ClaudeStrategy().buildArgs(agent("claude", { allowCommands: true, allowWeb: true }), "hi");

    expect(after(plain, "--disallowedTools")).toEqual([...CLAUDE_NEVER_TOOLS, "Bash", "PowerShell", "Monitor", "WebFetch", "WebSearch"]);
    expect(after(plain, "--allowedTools")).toEqual([]);
    expect(after(granted, "--allowedTools")).toEqual(["Bash", "PowerShell", "Monitor", "WebFetch", "WebSearch"]);
    expect(after(granted, "--disallowedTools")).toEqual([...CLAUDE_NEVER_TOOLS]);
  });

  test("claude keeps the patterns an agent wrote instead of allowing the whole tool", () => {
    const args = new ClaudeStrategy().buildArgs(agent("claude", { allowCommands: true, allowedTools: "Bash(git status:*)" }), "hi");

    expect(after(args, "--allowedTools")).toEqual(["Bash(git status:*)"]);
  });

  test("opencode gets shell and web rules only when granted", () => {
    const rules = (extra: object) => {
      const env = new OpenCodeStrategy().buildEnv(agent("opencode", extra));
      const agents = JSON.parse(env.OPENCODE_CONFIG_CONTENT!).agents;
      return (Object.values(agents).at(-1) as { permissions: { action: string }[] }).permissions.map((rule) => rule.action);
    };

    expect(rules({})).toEqual(["*", "read", "glob", "grep"]);
    expect(rules({ allowWeb: true, allowCommands: true })).toEqual(["*", "read", "glob", "grep", "shell", "webfetch", "websearch"]);
  });

  test("agy denies what was not granted and never a tool server", () => {
    const permissions = (extra: object) => {
      const args = new AntigravityStrategy().buildArgs(agent("antigravity", extra), "hi");
      return JSON.parse(after(args, "--settings")[0]!).permissions as { allow: string[]; deny: string[] };
    };

    expect(permissions({}).deny).toContain("command(*)");
    expect(permissions({ allowCommands: true, allowWeb: true })).toEqual({ allow: ["command(*)", "execute_url(*)", "read_url(*)"], deny: ["mcp(*)", "write_file(*)"] });
  });
});
