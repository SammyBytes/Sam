import z from "zod";

export type AgentError =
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
        reason: "not_allowed" | "sensitive";
      }>;
      message: string;
    };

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
