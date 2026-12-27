// Choosing a reply's data from an example, naming keys for the person, and keeping a service's own names.
import { expect, test } from "bun:test";
import { offered } from "../core/api/example";
import { keyFor } from "../core/api/keyname";
import { fieldName } from "../core/names";

test("offers the simple data of a pasted reply", () => {
  expect(offered('{"full_name":"a/b","count":3,"tags":["x"],"owner":{"id":1}}')?.map((d) => [d.name, d.type, d.list])).toEqual([["full_name", "string", false], ["count", "number", false], ["tags", "string", true]]);
  expect(offered("not json")).toBeNull();
  expect(offered("[1]")).toBeNull();
});

test("names a key after its service", () => {
  expect(keyFor("https://api.github.com/repos/{Input.text}")).toBe("STUDIO_API_API_GITHUB_COM");
  expect(keyFor("")).toBeUndefined();
});

test("keeps a service's snake_case name, so its reply still matches", () => {
  expect(fieldName("stargazers_count")).toBe("stargazers_count");
  expect(fieldName("My answer")).toBe("myAnswer");
});
