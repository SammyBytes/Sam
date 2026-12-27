// Two calls that work as they are, to see what the card does before writing one.
import { type Field, field } from "../schema";
import type { ApiSettings } from "../types";

export const EXAMPLES: { id: "repo" | "send"; api: ApiSettings; fields: () => Field[] }[] = [
  { id: "repo", api: { method: "GET", url: "https://api.github.com/repos/oven-sh/bun" }, fields: () => [field("full_name", "string"), field("stargazers_count", "number")] },
  { id: "send", api: { method: "POST", url: "https://httpbin.org/post", body: { text: "Hola" } }, fields: () => [] },
];
