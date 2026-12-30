import { expect, test } from "bun:test";
import { z } from "zod";
import { distinct, unique } from "./unique";

test("a list refuses repeated unique values and still tells models its shape", () => {
  const list = distinct(z.array(z.object({ id: unique(z.string()) })));
  expect(list.safeParse([{ id: "1" }, { id: "2" }]).success).toBe(true);
  expect(list.safeParse([{ id: "1" }, { id: "1" }]).success).toBe(false);
  expect(z.toJSONSchema(list)).toMatchObject({ type: "array" });
});
