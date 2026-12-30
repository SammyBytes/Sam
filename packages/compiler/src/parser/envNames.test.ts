import { expect, test } from "bun:test";
import { tokenize } from "../lexer";
import { Parser } from ".";

const parse = (source: string) => new Parser(tokenize(source)).parse();

test.each(["JSON", "sam", "z"])("a flow cannot be named %s", (name) => {
  expect(() => parse(`flow ${name}() { return 1 }`)).toThrow(/used by Sam itself/);
});

test.each(["z", "providers", "capabilities"])("a variable can be named %s", (name) => {
  expect(() => parse(`flow main() {\nlet ${name} = "a"\nreturn ${name}\n}`)).not.toThrow();
});

test.each([".env.local.example", ".env.production.template"])("reads the committed %s", (path) => {
  expect(() => parse(`flow main() { return file("${path}") }`)).not.toThrow();
});
