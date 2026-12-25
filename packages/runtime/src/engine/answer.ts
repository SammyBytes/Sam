import type z from "zod";
import type { AgentError } from "../errors";
import { err, ok, type Result } from "../result";

/** The JSON of an answer, with or without a code fence. */
export function parseAnswer(answer: string): unknown {
  return JSON.parse(answer.replace(/^```json\s*|\s*```$/g, "").trim());
}

/** An agent's text as the shape its `use` asked for. */
export async function readAnswer<TSchema>(
  agentName: string,
  answer: string,
  schema: z.ZodType<TSchema>,
): Promise<Result<TSchema, AgentError>> {
  let parsedJson: unknown;
  try {
    parsedJson = parseAnswer(answer);
  } catch (jsonError) {
    return err({
      code: "PARSE_ERROR",
      agentName,
      rawOutput: answer,
      message: `Failed to parse JSON output from agent '${agentName}': ${jsonError instanceof Error ? jsonError.message : String(jsonError)}`,
    });
  }

  const parsed = await schema.safeParseAsync(parsedJson);
  if (parsed.success) return ok(parsed.data);
  return err({
    code: "VALIDATION_ERROR",
    agentName,
    rawOutput: answer,
    issues: parsed.error.issues,
    message: `Output from agent '${agentName}' failed schema validation.`,
  });
}
