// Turns what was run into what is known. Pure: no model takes part.
import type { LineVerdict, Mutant, PromiseVerdict, TestResult, TestRun } from "./types";

const SENSITIVE = /secret|token|auth|privacy|password|publish|github|worktree|serve|permission|sandbox/i;

export const isSensitive = (file: string) => SENSITIVE.test(file);

/** Sources worth a blind test first: sensitive ones, then those with most changed lines. */
export function byWorry(lines: { file: string }[]): string[] {
  const changed = new Map<string, number>();
  for (const { file } of lines) changed.set(file, (changed.get(file) ?? 0) + 1);
  return [...changed.keys()].sort((a, b) =>
    Number(isSensitive(b)) - Number(isSensitive(a)) || changed.get(b)! - changed.get(a)! || a.localeCompare(b));
}

export function parsePromises(markdown: string): { id: string; text: string }[] {
  const items = markdown.split("\n").flatMap((line) => line.match(/^\s*-\s+(.+)$/)?.[1] ?? []);
  return items.map((text, i) => ({ id: `P${i + 1}`, text: text.replace(/^P\d+:\s*/, "") }));
}

const key = (test: TestResult) => `${test.file}\n${test.fullName}`;

/**
 * A promise holds when nothing fails on the head and, for new behavior, at least
 * one of its tests fails on the base by assertion. A refactor only has to pass.
 */
export function judgePromises(
  promises: { id: string; text: string }[],
  head: TestRun,
  base: TestRun,
  refactor = false,
): PromiseVerdict[] {
  const before = new Map(base.results.map((test) => [key(test), test.outcome]));
  return promises.map(({ id, text }) => {
    const mine = head.results.filter((test) => new RegExp(`\\b${id}\\b`).test(test.fullName) && test.outcome !== "skipped");
    const state = mine.length === 0 ? "untested"
      : mine.some((test) => test.outcome === "assertion") ? "broken"
      : mine.every((test) => test.outcome === "pass") && (refactor || mine.some((test) => before.get(key(test)) === "assertion")) ? "held"
      : "weak";
    const failures = mine.filter((test) => test.outcome === "assertion")
      .map((test) => `${test.name} (${test.file}): ${test.message?.split("\n").find((line) => line.trim()) ?? "failed"}`);
    return { id, text, state, tests: mine.map((test) => test.name), failures };
  });
}

export const mutantKey = (m: Mutant) => `${m.file}:${m.line}:${m.column}:${m.mutator}:${m.replacement}`;

/**
 * @param blind mutants run against the blind tests
 * @param repo the survivors (or all, if there were no blind tests) run against the repository's tests
 */
export function judgeLines(
  lines: { file: string; line: number; text: string }[],
  blind: Mutant[],
  repo: Mutant[],
): LineVerdict[] {
  const byRepo = new Map(repo.map((m) => [mutantKey(m), m]));
  const all = new Map([...blind, ...repo].map((m) => [mutantKey(m), m]));
  const killedByBlind = new Set(blind.filter((m) => m.status === "killed").map(mutantKey));
  return lines.map(({ file, line, text }) => {
    const mine = [...all.entries()].filter(([, m]) => m.file === file && m.line === line);
    const survivors = mine.filter(([k]) => !killedByBlind.has(k) && byRepo.get(k)?.status !== "killed");
    const state = mine.length === 0 ? "unchecked"
      : survivors.length ? "survived"
      : mine.every(([k]) => killedByBlind.has(k)) ? "new-tests"
      : "old-tests";
    return {
      file, line, text, state,
      sensitive: isSensitive(file),
      textOnly: survivors.length > 0 && survivors.every(([, m]) => m.mutator === "StringLiteral"),
    };
  });
}

/** What a person has to read, most worrying first. */
export function toRead(lines: LineVerdict[]): LineVerdict[] {
  const rank = (l: LineVerdict) => (l.sensitive ? 0 : 3) + (l.textOnly ? 2 : l.state === "unchecked" ? 1 : 0);
  return lines
    .filter((l) => l.state === "survived" || l.state === "unchecked")
    .sort((a, b) => rank(a) - rank(b) || a.file.localeCompare(b.file) || a.line - b.line);
}
