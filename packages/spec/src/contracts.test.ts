import { describe, expect, test } from "bun:test";
import {
  AgentRunner,
  CAPABILITY_REQUIRES,
  CLAUDE_PERMISSION_MODES,
  CapabilityKind,
  ForgeAuth,
  ForgeProvider,
  ProviderProtocol,
  RETRY_LIMIT,
  SandboxProvider,
  VcsKeep,
  VcsMode,
  RUNNER_PROFILES,
  VcsProvider,
  VcsPublish,
} from "./index";

const expectedEnums = [
  ["AgentRunner", AgentRunner, ["opencode", "claude", "antigravity", "mock"]],
  [
    "ProviderProtocol",
    ProviderProtocol,
    ["openai-compatible", "anthropic"],
  ],
  ["CapabilityKind", CapabilityKind, ["vcs", "forge", "sandbox", "document"]],
  ["VcsProvider", VcsProvider, ["git", "directory"]],
  ["VcsMode", VcsMode, ["in-place", "worktree"]],
  ["VcsPublish", VcsPublish, ["none", "commit", "push", "pr"]],
  ["VcsKeep", VcsKeep, ["always", "on-success", "never"]],
  ["ForgeProvider", ForgeProvider, ["github"]],
  ["ForgeAuth", ForgeAuth, ["auto", "app", "token", "none"]],
  ["SandboxProvider", SandboxProvider, ["local"]],
] as const;

describe("spec enums", () => {
  for (const [name, value, expected] of expectedEnums) {
    test(`${name} exposes the documented values`, () => {
      expect(Object.values(value)).toEqual(expected);
    });

    test(`${name} has no duplicate values`, () => {
      const values = Object.values(value);
      expect(new Set(values).size).toBe(values.length);
    });
  }

  test("Claude permission modes are the documented closed set", () => {
    expect(CLAUDE_PERMISSION_MODES).toEqual([
      "default",
      "acceptEdits",
      "plan",
      "auto",
      "dontAsk",
      "bypassPermissions",
      "manual",
    ]);
    expect(new Set(CLAUDE_PERMISSION_MODES).size).toBe(
      CLAUDE_PERMISSION_MODES.length,
    );
  });

  test("retry limit is the documented non-negative maximum", () => {
    expect(RETRY_LIMIT).toBe(5);
    expect(Number.isInteger(RETRY_LIMIT)).toBe(true);
    expect(RETRY_LIMIT).toBeGreaterThanOrEqual(0);
  });
});

describe("capability prerequisites", () => {
  const kinds = Object.values(CapabilityKind);
  const knownKinds = new Set<string>(kinds);

  test("declares an entry for every capability kind", () => {
    expect(Object.keys(CAPABILITY_REQUIRES).sort()).toEqual([...kinds].sort());
  });

  test("only names known kinds and never requires itself", () => {
    for (const kind of kinds) {
      for (const required of CAPABILITY_REQUIRES[kind]) {
        expect(knownKinds.has(required)).toBe(true);
        expect(required).not.toBe(kind);
      }
    }
  });

  test("matches the documented prerequisite table", () => {
    expect(CAPABILITY_REQUIRES[CapabilityKind.VCS]).toEqual([]);
    expect(CAPABILITY_REQUIRES[CapabilityKind.FORGE]).toEqual([]);
    expect(CAPABILITY_REQUIRES[CapabilityKind.SANDBOX]).toEqual([
      CapabilityKind.VCS,
    ]);
  });

  test("is acyclic", () => {
    const visiting = new Set<string>();
    const visited = new Set<string>();

    const visit = (kind: string): void => {
      expect(visiting.has(kind)).toBe(false);
      if (visited.has(kind)) return;
      visiting.add(kind);
      for (const required of CAPABILITY_REQUIRES[
        kind as keyof typeof CAPABILITY_REQUIRES
      ]) {
        visit(required);
      }
      visiting.delete(kind);
      visited.add(kind);
    };

    for (const kind of kinds) visit(kind);
    expect(visited.size).toBe(kinds.length);
  });

  test("is frozen so no consumer can mutate the contract", () => {
    expect(Object.isFrozen(CAPABILITY_REQUIRES)).toBe(true);
    for (const kind of kinds) {
      expect(Object.isFrozen(CAPABILITY_REQUIRES[kind])).toBe(true);
    }
  });
});

test("every runner says what it can guarantee, and can only write with a mode it has", () => {
  expect(Object.keys(RUNNER_PROFILES).sort()).toEqual(Object.values(AgentRunner).sort());
  for (const profile of Object.values(RUNNER_PROFILES)) {
    expect(profile.writeModes.filter((mode) => !profile.permissionModes.includes(mode))).toEqual([]);
    expect(profile.properties.filter((name) => profile.refused.includes(name))).toEqual([]);
    // a runner that cannot be held to permissions cannot have a write mode
    if (!profile.properties.includes("permissions")) expect(profile.writeModes).toEqual([]);
  }
});
