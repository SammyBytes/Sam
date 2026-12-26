import { expect, test } from "bun:test";
import { formatSource } from "./index";

test("keeps the '?' next to its call", () => {
  const source = "flow main(task: string) {\n  let spec = use A<S>(task) ?\n  check Tests?\n  return spec\n}\n";

  expect(formatSource(source)).toContain("use A<S>(task)?\n  check Tests?\n");
});
