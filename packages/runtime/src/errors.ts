import z from "zod";

/** Fields shared by every error after a `vcs` worktree may exist. */
interface AgentErrorWorktree {
  /** Worktree kept for inspection, when teardown decided to keep it. */
  worktree?: { path: string; branch: string };
}

type AgentErrorVariant =
  | {
      code: "AGENT_NOT_FOUND";
      agentName: string;
      message: string;
    }
  | {
      code: "RUNNER_NOT_SUPPORTED";
      agentName: string;
      runner: string;
      message: string;
    }
  | {
      code: "EXECUTION_ERROR";
      agentName: string;
      runner: string;
      exitCode: number | null;
      stderr: string;
      message: string;
    }
  | {
      code: "TIMEOUT_ERROR";
      agentName: string;
      timeoutMs: number;
      message: string;
    }
  | {
      code: "PARSE_ERROR";
      agentName: string;
      rawOutput: string;
      message: string;
    }
  | {
      code: "VALIDATION_ERROR";
      agentName: string;
      rawOutput: string;
      issues: z.core.$ZodIssue[];
      message: string;
    }
  | {
      code: "PROVIDER_NOT_FOUND";
      agentName: string;
      providerName: string;
      message: string;
    }
  | {
      code: "PROVIDER_NOT_SUPPORTED";
      agentName: string;
      protocol: string;
      message: string;
    }
  | {
      code: "PROVIDER_HTTP_ERROR";
      agentName: string;
      providerName: string;
      statusCode?: number;
      message: string;
    }
  | {
      code: "INPUT_TOO_LARGE";
      agentName: string;
      runner?: string;
      providerName?: string;
      message: string;
      retryable: false;
    }
  | {
      code: "CONTEXT_LIMIT_ERROR";
      agentName: string;
      providerName: string;
      statusCode?: number;
      message: string;
      retryable: false;
    }
  | {
      code: "CAPABILITY_ERROR";
      agentName: string;
      capability: string;
      /** Set when the runtime rejected an otherwise successful agent run. */
      outcome?: "rejected";
      /** Verification command that failed, when `outcome` is `rejected`. */
      command?: string;
      exit_code?: number;
      output_tail?: string;
      /** Worktree kept for inspection after a rejected run. */
      worktree?: { path: string; branch: string };
      message: string;
    }
  | {
      code: "CAPABILITY_MISSING";
      agentName: string;
      capability: string;
      message: string;
    }
  | {
      code: "PUBLISH_FAILED";
      agentName: string;
      capability: string;
      stage: "commit" | "push" | "pr";
      exit_code?: number;
      output_tail?: string;
      /** Worktree kept for inspection after a failed publish. */
      worktree?: { path: string; branch: string };
      message: string;
    }
  | {
      code: "WORKSPACE_NOT_DEFINED";
      agentName: string;
      message: string;
    }
  | {
      code: "WORKSPACE_NOT_FOUND";
      agentName: string;
      workspace: string;
      message: string;
    }
  | {
      code: "WORKSPACE_NOT_GIT_REPO";
      agentName: string;
      message: string;
    }
  | {
      code: "WORKTREE_CREATION_FAILED";
      agentName: string;
      message: string;
    }
  | {
      code: "WORKTREE_DELETION_FAILED";
      agentName: string;
      message: string;
    }
  | {
      code: "WORKTREE_REMOVAL_FAILED";
      agentName: string;
      message: string;
    }
  | {
      code: "GITHUB_APP_AUTH_FAILED";
      agentName?: string;
      statusCode?: number;
      message: string;
    }
  | {
      code: "MODEL_NOT_ALLOWED";
      agentName: string;
      model: string;
      allowedModels: string[];
      message: string;
    }
  | {
      code: "BUDGET_EXHAUSTED";
      agentName: string;
      budgetUsd?: number;
      message: string;
      retryable: false;
    }
  /** A `publish` nobody approved; an `api` call has its own shape. */
  | {
      code: "APPROVAL_DENIED";
      agentName: string;
      message: string;
    }
  | {
      code: "POLICY_CHANGED";
      agentName: string;
      message: string;
    }
  | {
      code: "DATA_PROTECTION_FAILED";
      agentName: string;
      message: string;
    }
  | {
      code: "TOKEN_LIMIT_REACHED";
      agentName: string;
      limit: number;
      used: number;
      message: string;
      retryable: false;
    }
  | {
      code: "WRITE_SCOPE_CHECK_FAILED";
      agentName: string;
      workspace: string;
      message: string;
    }
  | {
      code: "WRITE_SCOPE_VIOLATION";
      agentName: string;
      allowedPaths: string[];
      violations: Array<{
        path: string;
        reason: "not_allowed" | "sensitive" | "agent_config";
      }>;
      message: string;
    };

/** A failure from any stage, optionally carrying the worktree kept for it. */
export type AgentError = AgentErrorWorktree & AgentErrorVariant;

export type AgentErrorCode = AgentError["code"];

/** Stable category shared by hosts that need to react to a failure. */
export type ErrorCategory =
  | "usage"
  | "agent"
  | "timeout"
  | "provider"
  | "permission"
  | "capability"
  | "budget"
  | "file"
  | "internal";

/**
 * Classifies an error code into a stable category.
 *
 * @remarks
 * Hosts map categories to their own presentation, such as CLI exit codes. The
 * category is intentionally coarser than the error code: scripts can branch on
 * "permission" without knowing every future permission error.
 *
 * @param code - `error.code` from a Sam `Result`.
 * @returns The category, or `internal` for unknown codes.
 */
export function errorCategory(code: string): ErrorCategory {
  switch (code) {
    case "FLOW_INPUT_INVALID":
    case "INPUT_TOO_LARGE":
      return "usage";
    case "TIMEOUT_ERROR":
      return "timeout";
    case "API_REQUEST_INVALID":
      return "usage";
    case "API_CONFIG_ERROR":
    case "API_HOST_NOT_ALLOWED":
    case "APPROVAL_DENIED":
    case "DATA_PROTECTION_FAILED":
    case "POLICY_CHANGED":
      return "permission";
    case "API_CALL_LIMIT":
      return "budget";
    case "PROVIDER_NOT_FOUND":
    case "PROVIDER_NOT_SUPPORTED":
    case "PROVIDER_HTTP_ERROR":
    case "CONTEXT_LIMIT_ERROR":
    case "GITHUB_APP_AUTH_FAILED":
    case "API_HTTP_ERROR":
    case "API_RESPONSE_INVALID":
      return "provider";
    case "MODEL_NOT_ALLOWED":
    case "WRITE_SCOPE_CHECK_FAILED":
    case "WRITE_SCOPE_VIOLATION":
      return "permission";
    case "CAPABILITY_ERROR":
    case "CAPABILITY_MISSING":
    case "PUBLISH_FAILED":
    case "WORKTREE_CREATION_FAILED":
    case "WORKTREE_DELETION_FAILED":
    case "WORKTREE_REMOVAL_FAILED":
      return "capability";
    case "BUDGET_EXHAUSTED":
    case "TOKEN_LIMIT_REACHED":
      return "budget";
    case "FILE_READ_ERROR":
      return "file";
    case "AGENT_NOT_FOUND":
    case "RUNNER_NOT_SUPPORTED":
    case "EXECUTION_ERROR":
    case "PARSE_ERROR":
    case "VALIDATION_ERROR":
    case "WORKSPACE_NOT_DEFINED":
    case "WORKSPACE_NOT_FOUND":
    case "WORKSPACE_NOT_GIT_REPO":
      return "agent";
    default:
      return "internal";
  }
}

const listContextLimitErrors = [
  "context_length_exceeded",
  "context_length_exceeded_max_tokens",
  "context_length_exceeded_max_prompt_tokens",
  "context_length_exceeded_max_response_tokens",
];

const listContextLimitErrorsTokens = [
  "context window exceeded max tokens",
  "context window exceeded max prompt tokens",
  "context window exceeded max response tokens",
  "input prompt length exceeds max_input_chars",
  "input exceeds the context length limit",
  "maximum context length",
  "reduce the length",
  "too many tokens",
  "prompt is too long",
  "please reduce the length of the messages",
  "your input exceeds the context window of this model.",
];

/**
 * Determines whether an error is a context limit error based on the status code and error text.
 * @param statusCode The HTTP status code of the response.
 * @param errorText The error message text from the response.
 * @returns True if the error is a context limit error, false otherwise.
 */
export function isContextLimitError(
  statusCode: number,
  errorText: string,
): boolean {
  const message = errorText.toLowerCase();
  return (
    statusCode === 413 ||
    ((statusCode === 400 || statusCode === 422) &&
      (listContextLimitErrors.some((e) => message.includes(e)) ||
        listContextLimitErrorsTokens.some((e) => message.includes(e))))
  );
}
