import { describe, expect, test } from "bun:test";
import { Parser } from "../parser";
import { tokenize } from "../lexer";
import {
  bindingAt,
  buildSemanticModel,
  declarationAt,
  referenceAt,
  referencesTo,
  schemaNames,
  visibleBindingsAt,
} from "./index";

function modelFor(source: string) {
  const program = new Parser(tokenize(source)).parseOnly();
  return buildSemanticModel(program);
}

const SOURCE = `schema PatchResult {
  summary: string
  target: Target
}

schema Target {
  id: string
}

agent Fixer {
  runner: mock,
  workspace: "."
}

check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 30s
}

flow Repair(task: string) {
  let fix = use Fixer<PatchResult>("fix")
  let run = check Tests

  if (run.ok) {
    return fix
  }

  return run
}
`;

describe("buildSemanticModel", () => {
  test("indexes top-level declarations and their members", () => {
    const model = modelFor(SOURCE);

    expect(
      model.declarations.map((declaration) => `${declaration.kind}:${declaration.name}`),
    ).toEqual([
      "schema:PatchResult",
      "schema:Target",
      "agent:Fixer",
      "check:Tests",
      "flow:Repair",
    ]);

    const patch = model.declarations[0]!;
    expect(patch.members.map((member) => member.name)).toEqual([
      "summary",
      "target",
    ]);
    expect(patch.members[1]?.type).toEqual({
      kind: "schema",
      name: "Target",
      declarationId: "schema:Target",
    });
  });

  test("resolves agent, schema and check references", () => {
    const model = modelFor(SOURCE);
    const fixer = model.references.find((reference) => reference.name === "Fixer");
    const schema = model.references.find(
      (reference) => reference.name === "PatchResult" && reference.kind === "schema",
    );
    const check = model.references.find(
      (reference) => reference.name === "Tests" && reference.kind === "check",
    );

    expect(fixer?.targetId).toBe("agent:Fixer");
    expect(schema?.targetId).toBe("schema:PatchResult");
    expect(check?.targetId).toBe("check:Tests");
  });

  test("resolves schema references in field annotations", () => {
    const model = modelFor(SOURCE);
    const target = model.references.find(
      (reference) => reference.name === "Target" && reference.kind === "schema",
    );

    expect(target?.targetId).toBe("schema:Target");
    expect(target?.span.start.line).toBe(3);
  });

  test("builds flow scopes with params and let bindings", () => {
    const model = modelFor(SOURCE);
    const flow = model.scopes.find((scope) => scope.kind === "flow");

    expect(flow?.bindings.map((binding) => `${binding.kind}:${binding.name}`)).toEqual([
      "parameter:task",
      "let:fix",
      "let:run",
    ]);
    expect(flow?.bindings[1]?.type).toEqual({
      kind: "schema",
      name: "PatchResult",
      declarationId: "schema:PatchResult",
    });
    expect(flow?.bindings[2]?.type).toEqual({ kind: "check-result" });
  });

  test("resolves variable references to their binding", () => {
    const model = modelFor(SOURCE);
    const fix = model.references.find(
      (reference) => reference.name === "fix" && reference.kind === "variable",
    );
    const binding = model.scopes
      .flatMap((scope) => scope.bindings)
      .find((candidate) => candidate.name === "fix");

    expect(fix?.targetId).toBe(binding?.id);
  });

  test("keeps loop bindings in their own scope", () => {
    const model = modelFor(`
      check Tests {
        run: "bun test",
        cwd: ".",
        timeout: 30s
      }

      flow Main() {
        let repair = loop with { max_rounds: 2 } {
          let run = check Tests
          if (run.ok) {
            stop "passed", run
          }
        }
        return repair
      }
    `);

    expect(model.scopes.map((scope) => scope.kind)).toEqual([
      "module",
      "flow",
      "loop",
    ]);
    const loop = model.scopes[2]!;
    expect(loop.bindings.map((binding) => binding.name)).toEqual(["run"]);
  });

  test("queries declarations, bindings and references by position", () => {
    const model = modelFor(SOURCE);

    expect(declarationAt(model, { line: 1, column: 8 })?.name).toBe(
      "PatchResult",
    );
    expect(declarationAt(model, { line: 21, column: 6 })?.name).toBe("Repair");
    expect(bindingAt(model, { line: 22, column: 7 })?.binding.name).toBe("fix");

    const target = referenceAt(model, { line: 22, column: 17 });
    expect(target?.name).toBe("Fixer");
  });

  test("lists schema names for completion", () => {
    expect(schemaNames(modelFor(SOURCE))).toEqual(["PatchResult", "Target"]);
  });

  test("only exposes bindings that are declared before the position", () => {
    const model = modelFor(SOURCE);

    expect(
      visibleBindingsAt(model, { line: 22, column: 3 }).map(
        (binding) => binding.name,
      ),
    ).toEqual(["task"]);
    expect(
      visibleBindingsAt(model, { line: 22, column: 12 }).map(
        (binding) => binding.name,
      ),
    ).toEqual(["task", "fix"]);
    expect(
      visibleBindingsAt(model, { line: 24, column: 1 }).map(
        (binding) => binding.name,
      ),
    ).toEqual(["task", "fix", "run"]);
  });

  test("spans check references to the check name only", () => {
    const model = modelFor(SOURCE);
    const check = model.references.find(
      (reference) => reference.kind === "check",
    );

    expect(check?.span).toEqual({
      start: { line: 23, column: 19 },
      end: { line: 23, column: 24 },
    });
  });

  test("returns undefined targets for unresolved names", () => {
    const model = modelFor(`
      flow Main() {
        let value = use Missing<Unknown>("x")
        return value
      }
    `);

    const missing = model.references.find((reference) => reference.name === "Missing");
    expect(missing?.targetId).toBeUndefined();
    expect(referencesTo(model, "agent:Missing")).toEqual([]);
  });
});
