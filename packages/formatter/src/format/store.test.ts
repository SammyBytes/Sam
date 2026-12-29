import { expect, test } from "bun:test";
import { formatSource as format } from "./index";

test("formats a store and the named arguments of its calls", () => {
  const once = format(`schema R{id:string}
store S{provider:memory,schema:R}
flow main(id:string){S.append(id:id)?
let n=S.last(2,id:id)
return n}`);
  expect(once).toContain("S.append(id: id)?");
  expect(once).toContain("S.last(2, id: id)");
  expect(format(once)).toBe(once);
});
