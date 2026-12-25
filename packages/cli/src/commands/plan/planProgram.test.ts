import { describe, expect, test } from "bun:test";
import { Parser, tokenize, type ProgramNode } from "@sam-lang/compiler";
import { planFlow } from "./planProgram";
import { formatPlan } from "./formatPlan";
import { renderExpression, staticString } from "./renderExpression";

function plan(source: string, options: { full?: boolean } = {}) {
  const program: ProgramNode = new Parser(tokenize(source)).parse();
  const flow = program.body.find(
    (node) => node.type === "FlowDeclaration" && node.name === "main",
  );
  if (!flow || flow.type !== "FlowDeclaration") throw new Error("no main flow");
  return planFlow(program, flow, options);
}

const declarations = `
schema Patch {
  summary: string
}

agent Fixer {
  runner: mock,
  workspace: "."
}

agent Reviewer {
  provider: Remote,
  model: "test-model"
}

provider Remote {
  protocol: "openai-compatible",
  base_url: "http://localhost:1",
  api_key: "test"
}

check Tests {
  run: "bun test",
  cwd: ".",
  timeout: 30s
}
`;

describe("planFlow", () => {
  test("walks both sides of a conditional", () => {
    const report = plan(`
${declarations}
flow main() {
  let run = check Tests
  if (run.ok) {
    let review = use Reviewer<Patch>("review")
    return review
  } else {
    let fix = use Fixer<Patch>("fix")
    return fix
  }
}
`);

    expect(report.checks).toBe(1);
    expect(report.agents).toBe(2);
    const branch = report.steps.find((step) => step.kind === "branch");
    expect(branch).toMatchObject({
      kind: "branch",
      condition: "run.ok",
    });
    expect(branch?.kind === "branch" && branch.then[0]).toMatchObject({
      kind: "agent",
      agent: "Reviewer",
      provider: "Remote",
      model: "test-model",
    });
    expect(branch?.kind === "branch" && branch.else[0]).toMatchObject({
      kind: "agent",
      agent: "Fixer",
      runner: "mock",
    });
  });

  test("plans a bounded loop once with its max_rounds", () => {
    const report = plan(`
${declarations}
flow main() {
  let repair = loop with { max_rounds: 3 } {
    let run = check Tests
    if (run.ok) {
      stop "passed", run
    }
    let fix = use Fixer<Patch>("fix")
  }
  return repair
}
`);

    expect(report.checks).toBe(1);
    expect(report.agents).toBe(1);
    const loop = report.steps[0];
    expect(loop).toMatchObject({ kind: "loop", maxRounds: "3" });
    expect(loop?.kind === "loop" && loop.body[0]).toMatchObject({
      kind: "check",
      name: "Tests",
      command: "bun test",
    });
  });

  test("plans a for body once", () => {
    const report = plan(`
${declarations}
flow main(items: string) {
  for item in ["a", "b"] {
    let fix = use Fixer<Patch>("fix")
  }
  return "done"
}
`);

    expect(report.agents).toBe(1);
    expect(report.steps[0]).toMatchObject({
      kind: "for",
      iterator: "item",
      iterable: '["a", "b"]',
      parallel: false,
    });
  });

  test("resolves literal and static template prompts", () => {
    const report = plan(`
${declarations}
flow main() {
  let a = use Fixer<Patch>("plain")
  let b = use Fixer<Patch>(\`prefix \${"value"}\`)
  return [a, b]
}
`);

    const agents = report.steps.filter((step) => step.kind === "agent");
    expect(agents[0]).toMatchObject({ prompt: "plain" });
    expect(agents[1]).toMatchObject({ prompt: "prefix value" });
  });

  test("marks prompts that depend on execution as dynamic", () => {
    const report = plan(`
${declarations}
flow main(input: string) {
  let fix = use Fixer<Patch>(\`fix \${input}\`)
  return fix
}
`);

    expect(report.steps[0]).toMatchObject({ kind: "agent", prompt: null });
  });

  test("omits branches with no calls but keeps the condition steps", () => {
    const report = plan(`
flow main() {
  let x = 1
  if (x > 0) {
    return "early"
  }
  return "late"
}
`);

    expect(report.steps).toEqual([]);
    expect(report.agents).toBe(0);
    expect(report.checks).toBe(0);
  });
});

describe("formatPlan", () => {
  test("renders branches, loops and dynamic prompts", () => {
    const report = plan(`
${declarations}
flow main(input: string) {
  let repair = loop with { max_rounds: 2 } {
    if (input == "x") {
      let review = use Reviewer<Patch>("review")
    } else {
      let fix = use Fixer<Patch>(input)
    }
  }
  return repair
}
`);

    const text = formatPlan(report);
    expect(text).toContain("loop (max_rounds: 2)");
    expect(text).toContain('if (input == "x")');
    expect(text).toContain("agent Reviewer provider=Remote model=test-model");
    expect(text).toContain("agent Fixer runner=mock");
    expect(text).toContain("prompt=<dynamic>");
  });

  test("says when there is nothing to plan", () => {
    const report = plan("flow main() { return 1 }");

    expect(formatPlan(report)).toContain("no agent or check calls found");
  });
});

describe("renderExpression", () => {
  test("renders comparisons, members and negations", () => {
    expect(renderExpression({ type: "Identifier", name: "run" })).toBe("run");
    expect(
      renderExpression({
        type: "BinaryExpression",
        operator: "==",
        left: { type: "Identifier", name: "run" },
        right: { type: "MemberExpression", object: { type: "Identifier", name: "run" }, property: "ok" },
      }),
    ).toBe('run == run.ok');
    expect(
      renderExpression({
        type: "UnaryExpression",
        operator: "!",
        argument: { type: "Identifier", name: "ok" },
      }),
    ).toBe("!ok");
  });
});

describe("staticString", () => {
  test("returns null for identifiers and computed calls", () => {
    expect(staticString({ type: "Identifier", name: "x" })).toBeNull();
    expect(
      staticString({
        type: "CallExpression",
        callee: { type: "Identifier", name: "file" },
        arguments: [{ type: "Literal", value: "spec.md" }],
      }),
    ).toBeNull();
  });
});

describe("node ids", () => {
  test("agent, check, branch and for steps carry Flow:line:column ids", () => {
    const report = plan(`${declarations}
flow main(x: string) {
  let run = check Tests
  if (run.ok) {
    for item in [x] {
      let r = use unsafe Fixer(item)
    }
  }
}
`);
    const ids: string[] = [];
    const collect = (steps: typeof report.steps): void => {
      for (const step of steps) {
        if (step.id) ids.push(step.id);
        if (step.kind === "branch") {
          collect(step.then);
          collect(step.else);
        }
        if (step.kind === "for" || step.kind === "loop") collect(step.body);
      }
    };
    collect(report.steps);
    expect(ids.length).toBe(4);
    expect(new Set(ids).size).toBe(4);
    for (const id of ids) expect(id).toMatch(/^main:\d+:\d+$/);
  });
});

describe("--full", () => {
  const source = `${declarations}
flow main(x: string) {
  let run = check Tests
  if (run.ok) {
    return run
  }
  for item in [x] {
    let y = item
  }
  return run
}
`;

  test("default plan omits control flow without calls", () => {
    const kinds = plan(source).steps.map((step) => step.kind);
    expect(kinds).toEqual(["check"]);
  });

  test("full plan keeps every if and for with an id", () => {
    const steps = plan(source, { full: true }).steps;
    expect(steps.map((step) => step.kind)).toEqual(["check", "branch", "for"]);
    for (const step of steps) expect(step.id).toMatch(/^main:\d+:\d+$/);
    expect(plan(source, { full: true }).checks).toBe(1);
  });
});

describe("plan and api", () => {
  test("lists where each api sends data and never prints a literal token", () => {
    const program = new Parser(
      tokenize(`api Send(text: string) { method: "POST", base_url: "https://x.example/", path: "/p", body: text, token: "sk-literal" }
        flow main(t: string) { let r = call Send(t)  return r }`),
    ).parse();
    const report = planFlow(program, program.body.find((node) => node.type === "FlowDeclaration") as never);

    expect(report.apis).toEqual([{ name: "Send", method: "POST", destination: "https://x.example/p" }]);
    expect(report.steps).toMatchObject([{ kind: "api", name: "Send" }]);
    expect(formatPlan(report)).not.toContain("sk-literal");
  });
});
