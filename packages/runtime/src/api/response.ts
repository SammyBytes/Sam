import { err, ok, type Result } from "../result";
import { apiError } from "./request";
import type { ApiDefinition, ApiError } from "./types";

export const MAX_RESPONSE_BYTES = 1024 * 1024;

/** Reads a successful response and keeps only what `returns` declares. */
export async function readResponse(api: ApiDefinition, response: Response): Promise<Result<unknown, ApiError>> {
  if (!api.returns) {
    await response.body?.cancel();
    return ok(null);
  }
  const text = await readCapped(response);
  if (text === undefined) return err(apiError(api, "API_RESPONSE_INVALID", "answered with more than 1 MiB.", response.status));

  const parsed = api.returns.safeParse(parseJson(text));
  if (parsed.success) return ok(parsed.data);
  // field names only: the values may be private
  const fields = parsed.error.issues.map((issue) => issue.path.join(".") || "(body)").join(", ");
  return err(apiError(api, "API_RESPONSE_INVALID", `answered with data that does not match its schema at: ${fields}.`, response.status));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

async function readCapped(response: Response): Promise<string | undefined> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength;
    if (size > MAX_RESPONSE_BYTES) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}
