# Runtime metrics

How runs went, so a flow can be compared with its earlier self.

## Contract

- `createMetricsCollector(run)` reads the run's events; `finish` returns one record.
- `appendMetrics(directory, record)` adds it to `runs.jsonl`, one line per run.
- `summarize(records)` groups steps by flow, step and model.

## Guarantees and limits

- No prompts, answers, commands, arguments or error messages: names, counts and
  error codes only.
- What a runner does not report stays `null`. It is never estimated here.
- Not an audit record: the file is not chained and losing it does not stop a run.
