import type { FlowNode, StatementNode } from "../../parser/ast";

/** Allocates deterministic helper names. */
export interface NameAllocator {
  take(preferred: string): string;
}

/**
 * Allocates deterministic, collision-free identifiers for generated helpers.
 * The preferred name is kept for the first allocation so existing output stays
 * stable; later allocations get a numeric suffix. User-declared identifiers are
 * reserved up front so generated temporaries can never shadow them.
 */
export function createNameAllocator(
  reserved: Iterable<string>,
): NameAllocator {
  const used = new Set(reserved);

  return {
    take(preferred: string): string {
      if (!used.has(preferred)) {
        used.add(preferred);
        return preferred;
      }

      let suffix = 2;
      while (used.has(`${preferred}_${suffix}`)) {
        suffix++;
      }

      const name = `${preferred}_${suffix}`;
      used.add(name);
      return name;
    },
  };
}

/** Collects every name a flow declares, so helpers never shadow them. */
export function collectDeclaredNames(flowNode: FlowNode): Set<string> {
  const names = new Set<string>(["sam", "z", "chunk"]);

  const walkStatements = (statements: StatementNode[]): void => {
    for (const statement of statements) {
      switch (statement.type) {
        case "LetStatement": {
          const declared = Array.isArray(statement.name)
            ? statement.name
            : [statement.name];
          for (const name of declared) {
            names.add(name);
          }
          if (statement.value.type === "ForStatement") {
            names.add(statement.value.iterator);
            walkStatements(statement.value.body);
          }
          if (statement.value.type === "LoopExpression") {
            walkStatements(statement.value.body);
          }
          break;
        }
        case "ExpressionStatement":
          if (statement.expression.type === "LoopExpression") {
            walkStatements(statement.expression.body);
          }
          break;
        case "ForStatement":
          names.add(statement.iterator);
          walkStatements(statement.body);
          break;
        case "IfStatement":
          walkStatements(statement.thenBranch);
          if (statement.elseBranch) {
            walkStatements(statement.elseBranch);
          }
          break;
      }
    }
  };

  for (const param of flowNode.params) {
    names.add(param.name);
  }
  walkStatements(flowNode.body);

  return names;
}
