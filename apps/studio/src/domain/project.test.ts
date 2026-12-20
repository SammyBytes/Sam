import { expect, test } from "bun:test";
import { projectNameProblem } from "./project";

test("plain names are accepted", () => {
  for (const name of ["my-flow", "review_2", "v1.2", "A"]) expect(projectNameProblem(name)).toBeNull();
});

test("a name that is not a plain folder name says why", () => {
  expect(projectNameProblem("")).toBe("Give the project a name.");
  expect(projectNameProblem(".hidden")).toBe("The name cannot start with a dot.");
  expect(projectNameProblem("a".repeat(65))).toBe("Keep the name under 64 characters.");
  for (const name of ["my flow", "a/b", "x\\y", "ñandú", "x;y"]) expect(projectNameProblem(name)).toBe("Use letters, numbers, dots, dashes and underscores only.");
});
