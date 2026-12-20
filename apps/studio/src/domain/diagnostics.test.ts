import { expect, test } from "bun:test";
import { parseDiagnostics } from "./diagnostics";

const report = (diagnostics: unknown[]) => ({ version: 1, files: [{ file: "a.sb", diagnostics }] });
const d = (severity: string, line: number, column = 1) => ({
  code: "c", severity, message: "m", span: { start: { line, column }, end: { line, column } },
});

test("flattens the report and sorts errors first, then by position", () => {
  const out = parseDiagnostics(report([d("warning", 1), d("error", 9), d("error", 2, 5), d("error", 2, 1)]));
  expect(out.map((x) => [x.severity, x.line, x.column])).toEqual([
    ["error", 2, 1], ["error", 2, 5], ["error", 9, 1], ["warning", 1, 1],
  ]);
});

test("an empty report gives no diagnostics", () => {
  expect(parseDiagnostics(report([]))).toEqual([]);
});

test("an unknown severity is shown as an error rather than hidden", () => {
  expect(parseDiagnostics(report([d("fatal", 1)]))[0]!.severity).toBe("error");
});

test("rejects something that is not a report", () => {
  expect(() => parseDiagnostics({ nope: true })).toThrow();
});
