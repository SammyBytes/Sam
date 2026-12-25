// The "ask first" card: what the file says, and that `sam` asks what the card says.
import { afterAll, afterEach, describe, expect, jest, test } from "bun:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { insert } from "../core/compose";
import { readEvent } from "../core/events";
import { patch } from "../core/graph";
import { emptyFlow } from "../core/presets";
import { problems } from "../core/rules";
import { question, toSb } from "../core/sb";
import { setLanguage } from "../menu/i18n";
import { ask, forget, MOST_MINUTES, type Reply, waitMinutes } from "../state/approval";

setLanguage("es");

const CLI = join(import.meta.dir, "../../../../packages/cli/src/cli.ts");
const dir = mkdtempSync(join(tmpdir(), "sam-studio-approve-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const typed = '¿Envío "esto"?\n\\ ${no} `ya`';

function asking(text: string) {
  const made = insert(emptyFlow(), "approve", { x: 200, y: 0 }, { id: "start", out: "next" });
  return patch(made.flow, made.id, { prompt: text });
}

/** Runs the file as the app does, answering the first question. */
async function run(sb: string, approved: boolean) {
  const file = join(dir, "main.sb");
  writeFileSync(file, sb);
  const child = Bun.spawn(["bun", CLI, "run", file, "--events-verbose", "--no-stdin", "--approve-stdin", "--", "hola"], { cwd: dir, stdin: "pipe", stdout: "pipe", stderr: "pipe" });
  const events: NonNullable<ReturnType<typeof readEvent>>[] = [];
  let buffered = "";
  for await (const chunk of child.stdout) {
    const lines = (buffered + new TextDecoder().decode(chunk)).split("\n");
    buffered = lines.pop()!;
    for (const event of lines.map(readEvent)) {
      if (!event) continue;
      events.push(event);
      if (event.type !== "approval:request") continue;
      child.stdin.write(`{"id":${event.id},"approved":${approved}}\n`);
      child.stdin.flush();
    }
  }
  await child.exited;
  return events;
}

describe("ask first", () => {
  test("is not ready without a question", () => {
    expect(problems(asking("  ")).map((p) => p.short)).toContain("Falta la pregunta");
    expect(problems(asking("¿Sigo?"))).toEqual([]);
  });

  test.each([true, false])("`sam` asks what the card says, and takes %p for an answer", async (approved) => {
    const events = await run(toSb(asking(typed)), approved);

    expect(events.find((e) => e.type === "approval:request")).toMatchObject({ message: question(typed), data: "hola" });
    expect(events.at(-1)).toMatchObject({ type: "run:end", ok: approved });
  }, 30_000);
});

describe("the deadline", () => {
  const waiting = (minutes?: number) => {
    jest.useFakeTimers();
    const replies: Reply[] = [];
    ask({ message: "¿Sigo?", data: "" }, minutes, (reply) => replies.push(reply));
    return replies;
  };
  afterEach(() => {
    forget();
    jest.useRealTimers();
  });

  test("an hour unless the card says otherwise, a week at most", () => {
    expect([waitMinutes(), waitMinutes(0), waitMinutes(-3), waitMinutes(5), waitMinutes(1e9)]).toEqual([60, 60, 1, 5, MOST_MINUTES]);
  });

  test("past it, the answer is a no", () => {
    const replies = waiting(2);

    jest.advanceTimersByTime(119_000);
    expect(replies).toEqual([]);
    jest.advanceTimersByTime(1_000);
    expect(replies).toEqual(["expired"]);
  });

  test("a question taken down never answers", () => {
    const replies = waiting();

    forget();
    jest.advanceTimersByTime(MOST_MINUTES * 60_000);
    expect(replies).toEqual([]);
  });
});
