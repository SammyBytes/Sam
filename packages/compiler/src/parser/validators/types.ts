import { semanticError } from "@sam-lang/diagnostics";
import type { TypeAnnotation } from "../ast";

const PRIMITIVE_TYPES = new Set(["string", "number", "boolean"]);

export function validateTypeAnnotation(
  type: TypeAnnotation,
  schemas: Set<string>,
  contextLabel: string,
): void {
  if (type.kind === "ArrayType") {
    validateTypeAnnotation(type.elementType, schemas, contextLabel);
    return;
  }

  if (type.kind === "EnumType") {
    if (type.values.length === 0) {
      semanticError(
        `SemanticError: ${contextLabel} has an enum type with no values.`,
      );
    }
    const seen = new Set<string>();
    for (const value of type.values) {
      if (value.trim() === "") {
        semanticError(
          `SemanticError: ${contextLabel} has an empty enum value.`,
        );
      }
      if (seen.has(value)) {
        semanticError(
          `SemanticError: ${contextLabel} repeats enum value '${value}'.`,
        );
      }
      seen.add(value);
    }
    return;
  }

  if (!PRIMITIVE_TYPES.has(type.name) && !schemas.has(type.name)) {
    semanticError(
      `SemanticError: ${contextLabel} uses an undeclared type '${type.name}'.`,
    );
  }
}
