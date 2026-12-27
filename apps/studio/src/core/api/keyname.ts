// The person never names a key: it is named after the service, so it only ever goes there.
import { splitUrl } from "./url";

export function keyFor(url: string): string | undefined {
  const host = splitUrl(url)?.host.split(":")[0]?.toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "");
  return host ? `STUDIO_API_${host}` : undefined;
}

export const serviceOf = (url: string): string => splitUrl(url)?.host ?? "";
