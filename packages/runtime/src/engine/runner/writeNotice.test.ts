import { describe, expect, test } from "bun:test";
import { withWriteNotice } from "./writeNotice";

const agent = { name: "W", runner: "mock" as const, workspace: "." };

describe("the notice of where an agent may write", () => {
  test("follows the input of a writer, with its allow_paths", () => {
    const input = withWriteNotice({ ...agent, allowWrites: true, allowPaths: "src/**, tests/**" }, "do it");

    expect(input.startsWith("do it\n\n")).toBe(true);
    expect(input).toContain("\nsrc/**, tests/**\n");
  });

  test.each([{}, { allowPaths: "src/**" }, { allowWrites: false, allowPaths: "src/**" }])(
    "leaves the input of an agent that cannot write alone: %j",
    (extra) => {
      expect(withWriteNotice({ ...agent, ...extra }, "do it")).toBe("do it");
    },
  );
});
