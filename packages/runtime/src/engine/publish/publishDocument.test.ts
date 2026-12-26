import { afterEach, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRuntime } from "..";

const temporary: string[] = [];
afterEach(() => {
  for (const folder of temporary.splice(0)) fs.rmSync(folder, { recursive: true, force: true });
});

function folder(): string {
  const made = fs.mkdtempSync(path.join(os.tmpdir(), "sam-document-"));
  temporary.push(made);
  return made;
}

const writeTo = (workspace: string, file: string) =>
  createRuntime([], [], { workspace }, [{ name: "Report", kind: "document", provider: "markdown", path: file }]).publish("Report", "A\ntitle", "The body");

test("writes the title and body as a Markdown file and says where", async () => {
  const project = folder();
  const published = await writeTo(project, "reports/review.md");

  expect(published).toMatchObject({ ok: true, value: { location: "reports/review.md" } });
  expect(fs.readFileSync(path.join(project, "reports/review.md"), "utf8")).toBe("# A title\n\nThe body\n");
});

test.each(["../out.md", "/tmp/out.md", ".claude/notes.md", "src/index.ts", "secrets/out.md"])("refuses to write %s", async (file) => {
  expect((await writeTo(folder(), file)).ok).toBe(false);
});

test("does not write through a link that leaves the project", async () => {
  const project = folder();
  const outside = folder();
  fs.symlinkSync(outside, path.join(project, "reports"), process.platform === "win32" ? "junction" : "dir");

  expect((await writeTo(project, "reports/review.md")).ok).toBe(false);
  expect(fs.readdirSync(outside)).toEqual([]);
});

test("writes nothing when the document asks for approval and nobody gives it", async () => {
  const project = folder();
  const runtime = createRuntime([], [], { workspace: project, approver: async () => false }, [{ name: "Report", kind: "document", provider: "markdown", path: "r.md", approve: true }]);

  expect((await runtime.publish("Report", "t", "b")).ok).toBe(false);
  expect(fs.existsSync(path.join(project, "r.md"))).toBe(false);
});
