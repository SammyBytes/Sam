/** The little type information the model has. */

import type { ExpressionNode, TypeAnnotation } from "../../parser/ast";
import type { DeclarationSymbol, TypeRef } from "../model";
import type { WalkContext } from "./walk";

const PRIMITIVE_TYPES = new Set(["string", "number", "boolean"]);

export function typeFromAnnotation(
  annotation: TypeAnnotation,
  schemas: Map<string, DeclarationSymbol>,
): TypeRef {
  if (annotation.kind === "ArrayType") {
    return {
      kind: "array",
      elementType: typeFromAnnotation(annotation.elementType, schemas),
    };
  }
  if (annotation.kind === "EnumType") {
    return { kind: "enum", values: annotation.values };
  }
  if (PRIMITIVE_TYPES.has(annotation.name)) {
    return primitive(annotation.name);
  }
  const schema = schemas.get(annotation.name);
  if (schema) {
    return { kind: "schema", name: annotation.name, declarationId: schema.id };
  }
  return { kind: "unknown", name: annotation.name };
}

export function inferType(expression: ExpressionNode, context: WalkContext): TypeRef {
  switch (expression.type) {
    case "Literal":
      return primitive(typeof expression.value);
    case "TemplateLiteral":
      return primitive("string");
    case "UseExpression":
      return expression.schema
        ? {
            kind: "schema",
            name: expression.schema,
            declarationId: context.schemas.get(expression.schema)?.id,
          }
        : unknown();
    case "CheckExpression":
      return { kind: "check-result" };
    case "Identifier":
      return context.visible.get(expression.name)?.type ?? unknown();
    case "ArrayExpression": {
      const first = expression.elements[0];
      return {
        kind: "array",
        elementType: first ? inferType(first, context) : unknown(),
      };
    }
    case "BinaryExpression":
      return expression.operator === "??" ? inferType(expression.right, context) : primitive("boolean");
    case "UnaryExpression":
      return primitive("boolean");
    case "CallExpression":
      return expression.callee.type === "Identifier" &&
        expression.callee.name === "file"
        ? primitive("string")
        : unknown();
    default:
      return unknown();
  }
}

export function primitive(name: string): TypeRef {
  return { kind: "primitive", name };
}

export function unknown(): TypeRef {
  return { kind: "unknown" };
}
