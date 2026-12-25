import type { Diagnostic } from "@sam-lang/diagnostics";
import type { ApiNode } from "../parser/ast";

/** A credential written in the source ends up in version control. */
export function analyzeApi(api: ApiNode): Diagnostic[] {
  if (api.token?.type !== "StringLiteral") return [];
  return [
    {
      code: "lint/literal-secret",
      severity: "error",
      message: `Api '${api.name}' stores its token as a literal string.`,
      span: api.tokenSpan,
      help: 'Reference an environment variable, for example token: env("CRM_TOKEN").',
    },
  ];
}
