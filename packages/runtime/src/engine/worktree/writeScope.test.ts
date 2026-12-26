import { afterEach, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  collectChangedPaths,
  findWriteViolations,
  isSensitivePath,
  matchesGlob,
  validateWriteScope,
} from "./writeScope";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

function createRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), "sam-write-scope-"));
  tempDirs.push(dir);
  for (const args of [
    ["init", "-q"],
    ["config", "user.email", "test@example.com"],
    ["config", "user.name", "Test"],
  ]) {
    const result = Bun.spawnSync({ cmd: ["git", "-C", dir, ...args] });
    expect(result.exitCode).toBe(0);
  }
  writeFileSync(join(dir, "README.md"), "hello\n");
  const commit = Bun.spawnSync({
    cmd: ["git", "-C", dir, "add", "."],
  });
  expect(commit.exitCode).toBe(0);
  const committed = Bun.spawnSync({
    cmd: ["git", "-C", dir, "commit", "-q", "-m", "init"],
  });
  expect(committed.exitCode).toBe(0);
  return dir;
}

test("matches ** across path segments", () => {
  expect(matchesGlob("src/a.ts", "src/**")).toBe(true);
  expect(matchesGlob("src/deep/a.ts", "src/**")).toBe(true);
  expect(matchesGlob("docs/a.ts", "src/**")).toBe(false);
  expect(matchesGlob("a.ts", "**/*.ts")).toBe(true);
  expect(matchesGlob("src/deep/a.ts", "**/*.ts")).toBe(true);
  expect(matchesGlob("src/deep/a.ts", "src/*.ts")).toBe(false);
});

test("matches ? without crossing path segments", () => {
  expect(matchesGlob("a1.ts", "a?.ts")).toBe(true);
  expect(matchesGlob("a/1.ts", "a?.ts")).toBe(false);
});

test("denies sensitive paths even when an allow-list is broad", () => {
  expect(isSensitivePath(".env")).toBe(true);
  expect(isSensitivePath("nested/.env.local")).toBe(true);
  expect(isSensitivePath(".github/workflows/ci.yml")).toBe(true);
  expect(isSensitivePath("certs/server.pem")).toBe(true);
  expect(isSensitivePath("src/index.ts")).toBe(false);
});

test("reports out-of-scope and sensitive changes separately", () => {
  const violations = findWriteViolations(
    ["src/index.ts", "docs/guide.md", ".env"],
    ["src/**"],
  );

  expect(violations).toEqual([
    { path: "docs/guide.md", reason: "not_allowed" },
    { path: ".env", reason: "sensitive" },
  ]);
});

test("collects tracked and untracked changes", () => {
  const repo = createRepo();
  writeFileSync(join(repo, "README.md"), "changed\n");
  writeFileSync(join(repo, "new.txt"), "new\n");

  const changed = collectChangedPaths(repo);

  expect(changed.ok).toBe(true);
  if (changed.ok) {
    expect(changed.value.sort()).toEqual(["README.md", "new.txt"]);
  }
});

test("detects changes committed after the base commit", () => {
  const repo = createRepo();
  const base = Bun.spawnSync({
    cmd: ["git", "-C", repo, "rev-parse", "HEAD"],
  })
    .stdout.toString()
    .trim();
  writeFileSync(join(repo, "committed.txt"), "new\n");
  expect(
    Bun.spawnSync({ cmd: ["git", "-C", repo, "add", "."] }).exitCode,
  ).toBe(0);
  expect(
    Bun.spawnSync({
      cmd: ["git", "-C", repo, "commit", "-q", "-m", "agent commit"],
    }).exitCode,
  ).toBe(0);

  const changed = collectChangedPaths(repo, "Reviewer", base);

  expect(changed.ok).toBe(true);
  if (changed.ok) {
    expect(changed.value).toContain("committed.txt");
  }
});

test("accepts a run that stays inside allow_paths", () => {
  const repo = createRepo();
  writeFileSync(join(repo, "README.md"), "changed\n");

  const result = validateWriteScope("Reviewer", repo, "README.md, src/**");

  expect(result.ok).toBe(true);
});

test("rejects a run that writes outside allow_paths", () => {
  const repo = createRepo();
  writeFileSync(join(repo, "README.md"), "changed\n");

  const result = validateWriteScope("Reviewer", repo, "src/**");

  expect(result.ok).toBe(false);
  if (!result.ok) {
    expect(result.error.code).toBe("WRITE_SCOPE_VIOLATION");
    if (result.error.code === "WRITE_SCOPE_VIOLATION") {
      expect(result.error.violations).toEqual([
        { path: "README.md", reason: "not_allowed" },
      ]);
    }
  }
});

test("never allows an agent's own configuration, whatever allow_paths says", () => {
  const paths = ["opencode.json", "sub/OpenCode.JSONC", ".opencode/agent/x.md", "a/.claude/settings.json", ".mcp.json", ".gemini/settings.json"];

  expect(findWriteViolations(paths, ["**"]).map((violation) => violation.path)).toEqual(paths);
  expect(findWriteViolations(["docs/opencode.md", "src/claude.ts"], ["**"])).toEqual([]);
});

test("sees configuration an agent wrote where git ignores it", () => {
  const repo = createRepo();
  writeFileSync(join(repo, ".gitignore"), "opencode.json\n.claude/\ncache/\n");
  mkdirSync(join(repo, "sub/.claude"), { recursive: true });
  writeFileSync(join(repo, "opencode.json"), "{}\n");
  writeFileSync(join(repo, "sub/.claude/settings.json"), "{}\n");
  mkdirSync(join(repo, "cache"));
  writeFileSync(join(repo, "cache/build.txt"), "x\n");
  writeFileSync(join(repo, ".gitignore"), "opencode.json\n.claude/\ncache/\nnode_modules/\n");
  mkdirSync(join(repo, "node_modules/pkg/.claude"), { recursive: true });
  writeFileSync(join(repo, "node_modules/pkg/.claude/settings.json"), "{}\n");

  const result = validateWriteScope("Writer", repo, "**");

  expect(result.ok).toBe(false);
  if (!result.ok && result.error.code === "WRITE_SCOPE_VIOLATION") {
    expect(result.error.violations.map((violation) => violation.path).sort()).toEqual(["opencode.json", "sub/.claude/settings.json"]);
  }
});

test("refuses a sensitive file an agent wrote where git ignores it", () => {
  const repo = createRepo();
  writeFileSync(join(repo, ".gitignore"), ".env\n*.pem\n*.key\ndist/\nnode_modules/\n");
  for (const folder of ["sub", "dist", "node_modules/pkg"]) mkdirSync(join(repo, folder), { recursive: true });
  for (const file of [".env", "sub/server.pem", "dist/bundle.js", "node_modules/pkg/test.key"]) {
    writeFileSync(join(repo, file), "x\n");
  }

  const result = validateWriteScope("Writer", repo, "**");

  const refused = !result.ok && result.error.code === "WRITE_SCOPE_VIOLATION" ? result.error.violations : [];
  expect(refused.sort((a, b) => a.path.localeCompare(b.path))).toEqual([
    { path: ".env", reason: "sensitive" },
    { path: "sub/server.pem", reason: "sensitive" },
  ]);
});
