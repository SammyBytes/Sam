import { afterAll, describe, expect, test } from "bun:test";
import { z } from "zod";
import { createDataGuard } from "./guard";
import { createProtector } from "./protector";
import { sensitive } from "./sensitive";

const Claim = z.object({
  claimId: z.string(),
  nationalId: sensitive(z.string()),
  people: z.array(z.object({ account: sensitive(z.string()) })),
  notes: sensitive(z.array(z.string())),
});
const claim = { claimId: "8841", nationalId: "001-1234567-8", people: [{ account: "DO-99" }], notes: ['said "no"'] };

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { text } = (await request.json()) as { text: string };
    if (text.includes("boom")) return new Response(text, { status: 500 });
    return Response.json({ text: text.replaceAll("Ana", "<name_1>"), replacements: { "<name_1>": "Ana" } });
  },
});
afterAll(() => server.stop(true));

describe("data guard", () => {
  test("hides marked values, also inside JSON, and restores them", async () => {
    const guard = createDataGuard();
    guard.learn(Claim, claim);

    const sent = await guard.outbound(`claim 8841 of 001-1234567-8, DO-99. ${JSON.stringify(claim)}`);

    expect(sent.ok).toBe(true);
    for (const secret of ["001-1234567-8", "DO-99", "said"]) expect(sent.value).not.toContain(secret);
    expect(sent.value).toContain("8841");
    expect(guard.restore({ to: ["<nationalId_1>"], n: 1 })).toEqual({ to: ["001-1234567-8"], n: 1 });
  });

  test("replaces a very short value only where it stands alone", async () => {
    const guard = createDataGuard();
    guard.learn(z.object({ code: sensitive(z.string()) }), { code: "7" });

    expect((await guard.outbound("code 7, order 1777")).value).toBe("code <code_1>, order 1777");
  });

  test("never looks for a value inside a placeholder", async () => {
    const guard = createDataGuard();
    const Person = z.object({ name: sensitive(z.string()), seat: sensitive(z.string()), field: sensitive(z.string()) });
    guard.learn(Person, { name: "Mariela", seat: "1", field: "name" });

    const sent = (await guard.outbound("Mariela, seat 1, name")).value!;

    expect(sent).toBe("<name_1>, seat <seat_1>, <field_1>");
    expect((await guard.outbound(sent)).value).toBe(sent);
    expect(guard.restore(sent)).toBe("Mariela, seat 1, name");
  });

  test("renames placeholders the tool repeats, and refuses to mix two people", async () => {
    let answers = [
      { text: "<p> and x", replacements: { "<p>": "Alice" } },
      { text: "<p> and <data_1>", replacements: { "<p>": "Bob", "<data_1>": "Carol" } },
    ];
    const guard = createDataGuard(async () => answers.shift()!);

    await guard.outbound("Alice");
    const second = (await guard.outbound("Bob and Carol")).value!;
    expect(guard.restore(second)).toBe("Bob and Carol");

    answers = [{ text: "<p> <p>", replacements: { "<p>": "Dan" } }];
    expect((await guard.outbound("Alice and Dan")).ok).toBe(false);
  });

  test("lets the operator's tool replace free text", async () => {
    const guard = createDataGuard(createProtector(`http://127.0.0.1:${server.port}/protect`));

    expect((await guard.outbound("Ana complains")).value).toBe("<name_1> complains");
    expect(guard.restore("reply to <name_1>")).toBe("reply to Ana");
  });

  test("sends nothing when the tool fails, without quoting the text", async () => {
    const broken = [`http://127.0.0.1:${server.port}/`, ["false"], ["echo", "not json"]] as const;
    for (const target of broken) {
      const result = await createDataGuard(createProtector(target)).outbound("boom private-text");

      expect(result.ok).toBe(false);
      expect(JSON.stringify(result)).not.toContain("private-text");
    }
  });

  test("runs a command as the tool, and refuses an unsafe URL", async () => {
    const guard = createDataGuard(createProtector(["bun", "-e", 'process.stdout.write(await Bun.stdin.text())']));

    expect((await guard.outbound("same")).value).toBe("same");
    expect(() => createProtector("http://dlp.example.com")).toThrow("https");
    const empty = createProtector(["echo", '{"text":"x","replacements":{"<a>":""}}']);
    expect((await createDataGuard(empty).outbound("y")).ok).toBe(false);
  });
});
