import { describe, expect, test } from "bun:test";
import { extractFlowArgs } from "./args";
import { readPipedStdin } from "./input";

describe("extractFlowArgs", () => {
  test("options of run are never flow arguments", () => {
    expect(extractFlowArgs(["f.sb", "--events-verbose", "--dry-run", "--no-stdin", "hello"], "f.sb")).toEqual(["hello"]);
    expect(extractFlowArgs(["f.sb", "--events", "--json"], "f.sb")).toEqual([]);
  });
  test("everything after -- is the flow's, even something that looks like an option", () => {
    expect(extractFlowArgs(["f.sb", "--events-verbose", "--", "--events"], "f.sb")).toEqual(["--events"]);
  });
});

describe("readPipedStdin", () => {
  test("never reads when told not to, even with no arguments", async () => {
    expect(await readPipedStdin([], false)).toBeUndefined();
  });
  test("never reads when the flow already has arguments", async () => {
    expect(await readPipedStdin(["x"], true)).toBeUndefined();
  });
});

test("the token limit is not an argument of the flow", () => {
  expect(extractFlowArgs(["x.sb", "--token-limit", "100", "go"], "x.sb")).toEqual(["go"]);
  expect(extractFlowArgs(["x.sb", "--token-limit=100", "go"], "x.sb")).toEqual(["go"]);
});
