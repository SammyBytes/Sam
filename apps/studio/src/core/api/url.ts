// Read by hand: `new URL` would encode the braces of a data reference.
export type SplitUrl = { scheme: string; host: string; baseUrl: string; path: string; refs: string[] };

const REF = /\{([^{}]+\.[^{}]+)\}/g;

export const refsIn = (url: string): string[] => [...url.matchAll(REF)].map((m) => m[1]!);

export function splitUrl(url: string): SplitUrl | null {
  const parts = /^(https?):\/\/([^/?#]*)(.*)$/s.exec(url.trim());
  if (!parts) return null;
  const [, scheme = "", host = "", rest = ""] = parts;
  let count = 0;
  const path = (rest.startsWith("/") ? rest : `/${rest}`).replace(REF, () => `{p${count++}}`);
  return { scheme, host, baseUrl: `${scheme}://${host}`, path, refs: refsIn(rest) };
}
