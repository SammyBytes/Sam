import { describe, expect, test } from "bun:test";
import { generateCode } from "../codegen";
import { tokenize } from "../lexer";
import { Parser } from "./index";

const compile = (source: string) => generateCode(new Parser(tokenize(source)).parse());

const AGENT = 'agent A { runner: claude, workspace: "." }\nschema S { name: string }\ncheck Tests { run: "true", cwd: ".", timeout: 60s }\n';
const flow = (body: string) => `${AGENT}flow main(task: string) {\n${body}\n}\n`;

describe("?", () => {
  test("returns the failed result and goes on with the value", () => {
    const code = compile(flow("let spec = use A<S>(task)?\nreturn spec.name"));

    expect(code).toContain("if (!__try.ok) {");
    expect(code).toContain("return __try;");
    expect(code).toContain("const spec = __try.value;");
  });

  test("keeps the whole result of a check, which has no value", () => {
    expect(compile(flow("let run = check Tests?\nreturn run.output_tail"))).toContain("const run = __try;");
  });

  test("works on a call used only for its effect", () => {
    const code = compile(flow("check Tests?\ncheck Tests?\nreturn task"));

    expect(code).toContain("if (!__try.ok)");
    expect(code).toContain("if (!__try_2.ok)");
  });

  test("leaves the flow from inside a loop", () => {
    const code = compile(flow("let done = loop with { max_rounds: 2 } {\n  check Tests?\n}\nreturn done"));

    expect(code).toContain("__samReturn: true, value: __try");
  });

  test.each([
    "for item in [1] with { parallel: 2 } {\n  check Tests?\n}\nreturn task",
    "for item in [1] with { parallel: 2 } {\n  if (item == 1) {\n    let a = use A<S>(task)?\n  }\n}\nreturn task",
  ])("is refused inside a parallel for", (body) => {
    expect(() => compile(flow(body))).toThrow("parallel");
  });

  test.each(["let a = task?\nreturn a", "return use A<S>(task)?"])("is refused in %j", (body) => {
    expect(() => compile(flow(body))).toThrow();
  });

});
