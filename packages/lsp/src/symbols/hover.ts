/** What is shown over a name. */

import { type ASTNode, type ProgramNode, type SemanticModel, bindingById, declarationById, referenceAt } from "@sam-lang/compiler";
import { containsPosition, spanToRange } from "../convert";
import type { Hover, Position } from "../protocol";
import { formatTypeAnnotation, renderPropertyValue, formatTypeRef } from "./render";
import { DECLARATIONS, declarationLabel } from "./declarations";

/** Finds the declaration whose name contains `position` and describes it. */
export function hoverAt(
  program: ProgramNode,
  position: Position,
): Hover | null {
  for (const node of program.body) {
    const nameSpan = node.nameSpan ?? node.span;
    if (!nameSpan) continue;
    const range = spanToRange(nameSpan);
    if (!containsPosition(range, position)) continue;
    return {
      contents: { kind: "markdown", value: declarationHoverMarkdown(node) },
      range,
    };
  }
  return null;
}

/**
 * Describes the symbol under `position`, resolving references through the
 * semantic model.
 *
 * @remarks
 * A reference to a declaration shows the declaration summary; a reference to a
 * local binding shows its inferred type. Any other position falls back to
 * {@link hoverAt}.
 */
export function semanticHoverAt(
  program: ProgramNode,
  model: SemanticModel,
  position: Position,
): Hover | null {
  const reference = referenceAt(model, {
    line: position.line + 1,
    column: position.character + 1,
  });
  if (reference?.targetId) {
    const declaration = declarationById(model, reference.targetId);
    if (declaration) {
      const node = program.body.find(
        (candidate) =>
          candidate.name === declaration.name &&
          DECLARATIONS[candidate.type].kind === declaration.kind,
      );
      if (node) {
        return {
          contents: {
            kind: "markdown",
            value: declarationHoverMarkdown(node),
          },
          range: spanToRange(reference.span),
        };
      }
    }

    const found = bindingById(model, reference.targetId);
    if (found) {
      const type = found.binding.type
        ? `: ${formatTypeRef(found.binding.type)}`
        : "";
      return {
        contents: {
          kind: "markdown",
          value: `**${found.binding.kind}** \`${found.binding.name}${type}\``,
        },
        range: spanToRange(reference.span),
      };
    }
  }

  return hoverAt(program, position);
}

/** Renders the Markdown hover for one declaration. */
export function declarationHoverMarkdown(node: ASTNode): string {
  const header = `**${declarationLabel(node)}** \`${node.name}\``;

  if (node.type === "SchemaDeclaration") {
    return joinHover(
      header,
      "Fields",
      "No fields.",
      node.fields.map(
        (field) => `\`${field.name}: ${formatTypeAnnotation(field.fieldType)}${field.sensitive ? " sensitive" : ""}\``,
      ),
    );
  }

  if (node.type === "AgentDeclaration" || node.type === "ProviderDeclaration" || node.type === "CapabilityDeclaration") {
    return joinHover(
      header,
      "Properties",
      "No properties.",
      node.properties.map((property) => `\`${property.name}: ${renderPropertyValue(property.value)}\``),
    );
  }

  if (node.type === "ApiDeclaration") {
    return joinHover(header, "Call", "", [
      `\`${node.method} ${node.path}\``,
      ...node.params.map((param) => `\`${param.name}: ${formatTypeAnnotation(param.type)}\``),
    ]);
  }

  if (node.type === "McpDeclaration") {
    return joinHover(
      header,
      "Tools",
      "No tools.",
      node.tools.map((tool) => `\`${tool.mutates ? "mut " : ""}${tool.name}\``),
    );
  }

  if (node.type === "StoreDeclaration") {
    return joinHover(header, "Records", "", [
      `\`${node.provider}\``,
      `\`schema: ${node.schema}\``,
      ...(node.keep === undefined ? [] : [`\`keep: ${node.keep}\``]),
      ...(node.unique === undefined ? [] : [`\`unique: ${node.unique}\``]),
    ]);
  }

  if (node.type === "CheckDeclaration") {
    return joinHover(header, "Properties", "No properties.", [
      `\`run: ${JSON.stringify(node.command)}\``,
      `\`cwd: ${JSON.stringify(node.cwd)}\``,
      `\`timeout: ${node.timeoutMs}ms\``,
    ]);
  }

  return joinHover(
    header,
    "Parameters",
    "No parameters.",
    node.params.map(
      (param) => `\`${param.name}: ${formatTypeAnnotation(param.type)}\``,
    ),
  );
}

function joinHover(
  header: string,
  heading: string,
  empty: string,
  items: string[],
): string {
  const body =
    items.length === 0
      ? empty
      : [heading + ":", ...items.map((item) => `- ${item}`)].join("\n");
  return `${header}\n\n${body}`;
}
