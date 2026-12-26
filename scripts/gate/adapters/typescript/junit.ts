import type { TestResult, TestRun } from "../../types";

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (text: string) =>
  text.replace(/&(#x?[0-9a-fA-F]+|\w+);/g, (all, name: string) =>
    name.startsWith("#")
      ? String.fromCodePoint(Number(name[1] === "x" ? `0${name.slice(1)}` : name.slice(1)))
      : (ENTITIES[name] ?? all));

/** Reads the JUnit report of `bun test`. A file that did not load is not in it. */
export function parseJunit(xml: string, asked: string[]): TestRun {
  const results: TestResult[] = [];
  for (const [, attributes, body = ""] of xml.matchAll(/<testcase\b([^>]*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)) {
    const attribute = (name: string) => decode(attributes!.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1] ?? "");
    const failure = body.match(/<failure\b[^>]*type="([^"]*)"/)?.[1];
    const name = attribute("name");
    const message = body.match(/<failure\b[^>]*message="([^"]*)"/)?.[1];
    results.push({
      file: attribute("file").replaceAll("\\", "/"),
      name,
      ...(message ? { message: decode(message) } : {}),
      fullName: [attribute("classname"), name].filter(Boolean).join(" "),
      outcome: body.includes("<skipped") ? "skipped" : failure === undefined ? "pass" : failure === "AssertionError" ? "assertion" : "error",
    });
  }
  const seen = new Set(results.map((r) => r.file));
  return { results, unloaded: asked.filter((file) => !seen.has(file)) };
}
