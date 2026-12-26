/** The two requests the bot makes to `sam serve`: start a run, then wait for its result. */
export interface SamOptions {
  url: string;
  secret: string;
  pollMs?: number;
  timeoutMs?: number;
}

interface RunRecord {
  state: string;
  exitCode?: number | null;
  /** The `sam run --json` envelope: a failed run also carries `error` at its top. */
  result?: { result?: { text?: unknown }; error?: { code?: string } } | null;
}

export async function summarize(sam: SamOptions, owner: string, repo: string, key?: string): Promise<string> {
  const headers: Record<string, string> = { authorization: `Bearer ${sam.secret}` };
  const started = await fetch(`${sam.url}/summary`, {
    method: "POST",
    headers: key ? { ...headers, "idempotency-key": key } : headers,
    body: JSON.stringify({ owner, repo }),
  });
  if (started.status !== 202) throw new Error(`sam serve answered ${started.status}`);
  const { run } = (await started.json()) as { run: string };

  const deadline = Date.now() + (sam.timeoutMs ?? 5 * 60_000);
  while (Date.now() < deadline) {
    const response = await fetch(`${sam.url}/runs/${run}`, { headers });
    if (!response.ok) throw new Error(`sam serve answered ${response.status} for run ${run}`);
    const record = (await response.json()) as RunRecord;
    if (record.state !== "queued" && record.state !== "running") return textOf(run, record);
    await Bun.sleep(sam.pollMs ?? 2000);
  }
  throw new Error(`run ${run} did not finish in time`);
}

function textOf(run: string, record: RunRecord): string {
  const text = record.result?.result?.text;
  if (record.exitCode === 0 && typeof text === "string") return text;
  throw new Error(`run ${run} failed: ${record.result?.error?.code ?? record.state}`);
}
