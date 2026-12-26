import { afterEach, describe, expect, test } from "bun:test";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createEventTap, type EventTap, type RuntimeEvent } from "@sam-lang/runtime";
import { executeProgram } from "./execute";
import { prepareProgram } from "./program";

const SOURCE = `
check Tests {
  run: "true"
  cwd: "."
  timeout: 30s
}

flow main() {
  let run = check Tests
  return run
}
`;

const directories: string[] = [];

afterEach(async () => {
  await Promise.all(directories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function auditedRun(events?: EventTap) {
  const directory = await mkdtemp(join(tmpdir(), "sam-audit-"));
  directories.push(directory);
  const program = prepareProgram(SOURCE, join(directory, "program.sb"), undefined, [], undefined);
  const { audit } = await executeProgram(program, { auditConfig: { directory, content: false }, events });
  const text = await readFile(audit!.file, "utf8");
  return text.trim().split("\n").map((line) => JSON.parse(line));
}

const checks = (entries: { kind: string }[]) => entries.filter((entry) => entry.kind === "check");
const EXPECTED = [{ kind: "check", name: "Tests", ok: true, exitCode: 0 }];

describe("auditing a flow that runs a check", () => {
  test("writes exactly one check entry without an events listener", async () => {
    expect(checks(await auditedRun())).toMatchObject(EXPECTED);
  });

  test("writes exactly one entry with a listener, and still emits the step events", async () => {
    const events: RuntimeEvent[] = [];

    const entries = await auditedRun(createEventTap((event) => void events.push(event)));

    expect(checks(entries)).toMatchObject(EXPECTED);
    const steps = events.filter((event) => "kind" in event && event.kind === "check");
    expect(steps.map((event) => event.type)).toEqual(["step:start", "step:end"]);
  });
});
