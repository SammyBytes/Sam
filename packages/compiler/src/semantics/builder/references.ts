/** Records who names what. */

import type { SourceSpan } from "@sam-lang/diagnostics";
import type { TypeAnnotation } from "../../parser/ast";
import type { DeclarationSymbol, Reference, ReferenceKind } from "../model";

export function addReference(
  references: Reference[],
  name: string,
  kind: ReferenceKind,
  span: SourceSpan,
  targetId: string | undefined,
): void {
  references.push({
    name,
    kind,
    span,
    ...(targetId ? { targetId } : {}),
  });
}

export function addTypeReference(
  annotation: TypeAnnotation,
  schemas: Map<string, DeclarationSymbol>,
  references: Reference[],
): void {
  if (annotation.kind === "ArrayType") {
    addTypeReference(annotation.elementType, schemas, references);
    return;
  }
  if (annotation.kind !== "BaseType" || !annotation.span) return;
  const declaration = schemas.get(annotation.name);
  if (!declaration) return;
  addReference(references, annotation.name, "schema", annotation.span, declaration.id);
}
