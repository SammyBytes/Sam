import { describe, expect, test } from "bun:test";
import { envNeeds } from "./env";
import type { Plan, Step } from "./plan";

const agent = (id: string, name: string, provider?: string): Step => ({ kind: "agent", id, agent: name, variant: "safe", provider });
const plan = (...steps: Step[]): Plan => ({ flow: "F", agents: 0, checks: 0, steps });

const source = `
edition "2026"
// api_key: env("IN_A_COMMENT")
provider Groq {
  base_url: env("GROQ_BASE_URL"),   // https://api.groq.com
  api_key: env("GROQ_API_KEY")
}
provider Other { api_key: env("OTHER_KEY") }
agent Summarizer { provider: Groq, model: "m" }
agent Local { runner: claude, workspace: env("WORK_DIR") }
agent Unused { provider: Other, model: "m" }
`;

describe("envNeeds", () => {
  test("the variables of the providers the steps use, in order, once", () => {
    expect(envNeeds(source, plan(agent("1", "Summarizer", "Groq"), agent("2", "Summarizer", "Groq")))).toEqual(["GROQ_BASE_URL", "GROQ_API_KEY"]);
  });
  test("an agent's own variables count too", () => {
    expect(envNeeds(source, plan(agent("1", "Local")))).toEqual(["WORK_DIR"]);
  });
  test("providers and agents the flow never calls are ignored", () => {
    expect(envNeeds(source, plan(agent("1", "Local")))).not.toContain("OTHER_KEY");
  });
  test("steps inside branches, loops and for-each are found", () => {
    const nested = plan(
      { kind: "branch", id: "b", condition: "x", then: [{ kind: "loop", id: "l", maxRounds: "3", body: [agent("1", "Local")] }], else: [] },
      { kind: "for", id: "f", iterator: "i", iterable: "xs", parallel: false, body: [agent("2", "Summarizer", "Groq")] },
    );
    expect(envNeeds(source, nested)).toEqual(["WORK_DIR", "GROQ_BASE_URL", "GROQ_API_KEY"]);
  });
  test("a comment is not a use, even when it looks like one, and a URL in a string is not a comment", () => {
    expect(envNeeds(source, plan(agent("1", "Summarizer", "Groq")))).not.toContain("IN_A_COMMENT");
    expect(envNeeds('provider P { base_url: "https://x.test", api_key: env("K") }', plan(agent("1", "A", "P")))).toEqual(["K"]);
  });
  test("nothing needed when nothing reads the environment", () => {
    expect(envNeeds("agent A { runner: mock }", plan(agent("1", "A")))).toEqual([]);
    expect(envNeeds("", plan())).toEqual([]);
  });
});
