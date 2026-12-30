import { describe, expect, test } from "bun:test";
import { z } from "zod";
import { createDataGuard } from "../privacy/guard";
import { sensitive } from "../privacy/sensitive";

const member = z.object({ id: z.string(), email: sensitive(z.string()), phone: sensitive(z.string()) });
const record = { id: "a", email: "ada@example.com", phone: "8095550100" };
const prompt = "Write to ada@example.com or 8095550100";
const sent = async (guard: ReturnType<typeof createDataGuard>, granted?: string[]) => (await guard.outbound(prompt, granted)).value!;

describe("grants", () => {
  test("show a step only the fields it names", async () => {
    const guard = createDataGuard();
    guard.learnStored("Members", member, record);

    expect(await sent(guard)).toBe("Write to <email_1> or <phone_1>");
    expect(await sent(guard, ["Members.email"])).toBe("Write to ada@example.com or <phone_1>");
    expect(await sent(guard, ["Others.email"])).toBe("Write to <email_1> or <phone_1>");
  });

  test("do not show a value another system also marked", async () => {
    const guard = createDataGuard();
    guard.learnStored("Members", member, record);
    guard.learn(member, record);
    expect(await sent(guard, ["Members.email"])).toBe("Write to <email_1> or <phone_1>");
  });

  test("survive a model repeating the value", async () => {
    const guard = createDataGuard();
    guard.learnStored("Members", member, record);
    guard.echo(member, record);
    expect(await sent(guard, ["Members.email"])).toBe("Write to ada@example.com or <phone_1>");
  });
});
