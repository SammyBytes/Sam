import { describe, expect, test } from "bun:test";
import { errorCategory, isContextLimitError } from "./errors";

describe("isContextLimitError", () => {
  test("treats HTTP 413 as a context limit error regardless of the message", () => {
    expect(isContextLimitError(413, "payload too large")).toBe(true);
  });

  test("detects max_input_chars messages on HTTP 400", () => {
    expect(
      isContextLimitError(
        400,
        "Input prompt length exceeds max_input_chars for this agent.",
      ),
    ).toBe(true);
  });

  test("detects known context limit markers on HTTP 422", () => {
    expect(
      isContextLimitError(422, "This model's maximum context length is 8192"),
    ).toBe(true);
    expect(
      isContextLimitError(400, "Error: context_length_exceeded"),
    ).toBe(true);
  });

  test("ignores other client errors", () => {
    expect(isContextLimitError(400, "invalid request body")).toBe(false);
    expect(isContextLimitError(401, "invalid api key")).toBe(false);
    expect(isContextLimitError(500, "internal server error")).toBe(false);
  });
});

describe("errorCategory", () => {
  test("classifies usage and agent failures", () => {
    expect(errorCategory("FLOW_INPUT_INVALID")).toBe("usage");
    expect(errorCategory("INPUT_TOO_LARGE")).toBe("usage");
    expect(errorCategory("EXECUTION_ERROR")).toBe("agent");
    expect(errorCategory("AGENT_NOT_FOUND")).toBe("agent");
    expect(errorCategory("WORKSPACE_NOT_FOUND")).toBe("agent");
  });

  test("classifies runtime domains", () => {
    expect(errorCategory("TIMEOUT_ERROR")).toBe("timeout");
    expect(errorCategory("PROVIDER_HTTP_ERROR")).toBe("provider");
    expect(errorCategory("CONTEXT_LIMIT_ERROR")).toBe("provider");
    expect(errorCategory("GITHUB_APP_AUTH_FAILED")).toBe("provider");
    expect(errorCategory("MODEL_NOT_ALLOWED")).toBe("permission");
    expect(errorCategory("WRITE_SCOPE_VIOLATION")).toBe("permission");
    expect(errorCategory("CAPABILITY_ERROR")).toBe("capability");
    expect(errorCategory("PUBLISH_FAILED")).toBe("capability");
    expect(errorCategory("BUDGET_EXHAUSTED")).toBe("budget");
    expect(errorCategory("FILE_READ_ERROR")).toBe("file");
  });

  test("unknown codes are internal", () => {
    expect(errorCategory("SOMETHING_NEW")).toBe("internal");
  });
});
