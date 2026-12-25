import { describe, expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from "../parser";
import { analyze } from "./index";

const HEADER = `
vcs Tree { provider: git, mode: worktree, publish: none }
schema Claim { account: string sensitive, text: string }
schema Public { text: string }
schema Reply { body: string }
api Get() { method: "GET", base_url: "https://crm.example.com", path: "/c", returns: Claim }
api Open() { method: "GET", base_url: "https://crm.example.com", path: "/p", returns: Public }
api Send(reply: Reply) { method: "POST", base_url: "https://crm.example.com", path: "/r", body: reply }
agent Reader { runner: mock, workspace: "." }
agent Writer { runner: claude, workspace: ".", permission_mode: "acceptEdits", capabilities: [Tree], permissions { allow_writes: true, allow_paths: "src/**" } }
agent Shell { runner: claude, workspace: ".", allowed_tools: "Read, Bash" }
`;

const warnings = (body: string) =>
  analyze(new Parser(tokenize(`${HEADER} flow main(question: string) { ${body}  return question }`)).parse()).filter(
    (diagnostic) => diagnostic.code === "lint/rule-of-two",
  );

describe("rule of two", () => {
  test("warns when the answer to untrusted sensitive data is sent", () => {
    const found = warnings("let claim = call Get()  let draft = use Reader<Reply>(claim.value.text)  let sent = call Send(draft.value)");

    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("sent with 'Send'");
  });

  test("warns when an agent that can write reads it", () => {
    const found = warnings("let claim = call Get()  let text = claim.value.text  let done = use unsafe Writer(`fix ${text}`)");

    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("can change files");
  });

  test("warns when an agent with a shell reads it", () => {
    expect(warnings("let claim = call Get()  let done = use unsafe Shell(claim.value.text)")).toHaveLength(1);
  });

  test.each([
    ["approved", 'let claim = call Get()  let draft = use Reader<Reply>(claim.value.text)  let ok = approve "Send?" (draft.value)  let sent = call Send(draft.value)'],
    ["not sensitive", "let claim = call Open()  let draft = use Reader<Reply>(claim.value.text)  let sent = call Send(draft.value)"],
    ["trusted input", "let draft = use Reader<Reply>(question)  let sent = call Send(draft.value)"],
    ["nothing leaves", "let claim = call Get()  let draft = use Reader<Reply>(claim.value.text)"],
  ])("stays quiet when %s", (_, body) => {
    expect(warnings(body)).toEqual([]);
  });
});
