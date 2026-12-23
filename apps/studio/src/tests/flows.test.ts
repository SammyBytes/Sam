import { describe, expect, test } from "bun:test";
import { editorId, titleOf } from "../menu/flows";
import { readPast } from "../core/past";

describe("several flows in a project", () => {
  test("only Studio's drawings are shown", () => {
    expect(titleOf('{"name":"Review","steps":{"start":{}},"links":[]}')).toBe("Review");
    expect(titleOf('{"steps":{"start":{}}}')).toBe("");
    for (const other of [null, "", "not json", "{}", '{"steps":{}}', "[1]"]) expect(titleOf(other)).toBeUndefined();
  });
  test("each flow has its own editor", () => {
    expect(editorId("/a", "")).not.toBe(editorId("/a", "flow-2"));
  });
});

describe("a remembered run", () => {
  test("a file that is not one is left out", () => {
    expect(readPast('{"at":1,"input":"x","result":"","cost":0,"entries":[]}')?.at).toBe(1);
    for (const bad of ["", "null", "{}", '{"at":"1","entries":[]}', "{"]) expect(readPast(bad)).toBeNull();
  });
});
