/** A made-up tracker over MCP with fixed data, shaped like an issue API: a lot of metadata around a short text. */
const WORDS = ["amber", "basalt", "cobalt", "delta", "ember"];

export const codeWord = (number: number) => WORDS[(number - 1) % WORDS.length]!;

export function issue(number: number) {
  const user = { login: "reporter", id: 1000 + number, type: "User", url: "https://tracker.test/users/reporter", avatar_url: "https://tracker.test/avatars/reporter.png" };
  const api = `https://tracker.test/api/issues/${number}`;
  return {
    number,
    title: `Export fails for large projects (report ${number})`,
    body: [
      `The export stops half way when a project has many files. The code word of this report is ${codeWord(number)}.`,
      "Steps: open the project, choose Export, pick the archive format and wait. After a minute the progress bar stops.",
      "Expected: the archive is written and its path is shown. Actual: nothing is written and no error appears.",
      "It happens with and without the option to include history. Smaller projects export without trouble.",
    ].join("\n\n"),
    state: "open",
    url: api,
    html_url: `https://tracker.test/issues/${number}`,
    comments_url: `${api}/comments`,
    events_url: `${api}/events`,
    labels_url: `${api}/labels{/name}`,
    user,
    assignees: [user],
    labels: ["bug", "export"].map((name, index) => ({ id: index, name, color: "d73a4a", url: `https://tracker.test/api/labels/${name}`, default: false })),
    reactions: { total_count: 0, "+1": 0, "-1": 0, laugh: 0, hooray: 0, confused: 0, heart: 0, rocket: 0, eyes: 0 },
    created_at: "2026-01-02T10:00:00Z",
    updated_at: "2026-01-03T10:00:00Z",
  };
}

const TOOL = {
  name: "read_issue",
  description: "Reads one issue by its number.",
  inputSchema: { type: "object", properties: { number: { type: "integer" } }, required: ["number"] },
  annotations: { readOnlyHint: true },
};

function result(method: string, params: { arguments?: { number?: number } }): object | undefined {
  if (method === "server/discover") return { supportedVersions: ["2026-07-28"] };
  if (method === "tools/list") return { tools: [TOOL] };
  if (method === "tools/call") return { content: [{ type: "text", text: JSON.stringify(issue(params.arguments?.number ?? 1)) }] };
  return undefined;
}

if (import.meta.main) {
  for await (const line of console) {
    const { id, method, params } = JSON.parse(line);
    if (id === undefined) continue;
    const found = result(method, params ?? {});
    process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id, ...(found ? { result: found } : { error: { code: -32601, message: "Method not found" } }) })}\n`);
  }
}
