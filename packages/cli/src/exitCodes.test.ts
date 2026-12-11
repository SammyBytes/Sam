import { describe, expect, test } from "bun:test";
import { ExitCode, exitCodeForError } from "./exitCodes";

describe("exitCodeForError", () => {
  test("maps each category to its documented code", () => {
    expect(exitCodeForError("FLOW_INPUT_INVALID")).toBe(ExitCode.Usage);
    expect(exitCodeForError("INPUT_TOO_LARGE")).toBe(ExitCode.Usage);
    expect(exitCodeForError("EXECUTION_ERROR")).toBe(ExitCode.Agent);
    expect(exitCodeForError("TIMEOUT_ERROR")).toBe(ExitCode.Timeout);
    expect(exitCodeForError("PROVIDER_HTTP_ERROR")).toBe(ExitCode.Provider);
    expect(exitCodeForError("CONTEXT_LIMIT_ERROR")).toBe(ExitCode.Provider);
    expect(exitCodeForError("WRITE_SCOPE_VIOLATION")).toBe(
      ExitCode.Permission,
    );
    expect(exitCodeForError("PUBLISH_FAILED")).toBe(ExitCode.Capability);
    expect(exitCodeForError("BUDGET_EXHAUSTED")).toBe(ExitCode.Budget);
    expect(exitCodeForError("FILE_READ_ERROR")).toBe(ExitCode.File);
  });

  test("falls back to internal for unknown codes", () => {
    expect(exitCodeForError("SOMETHING_NEW")).toBe(ExitCode.Internal);
  });
});
