import { dataFor } from "../data";
import { fieldName } from "../names";
import { Pascal, type Field } from "../schema";
import { type Flow, type Step } from "../types";
import { refsIn, splitUrl } from "./url";
import { tr } from "../../i18n";

const KEY = /^STUDIO_API_[A-Z0-9_]+$/;
const LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/;

/** The only variables a card may read: never a provider's key, or anything else on this computer. */
export const apiKey = (s: Step): string | undefined => (s.api?.key && KEY.test(s.api.key) ? s.api.key : undefined);

const typeOfField = (f: Field, schema: string): string => {
  const one = f.type === "object" ? (f.fields.length ? `${schema}${Pascal(f.name)}` : "string") : f.type === "choice" ? "string" : f.type;
  return f.list ? `${one}[]` : one;
};

/** The type a piece of data is declared with in the file; nothing if Studio cannot tell. */
export function typeOfRef(flow: Flow, ref: string, block: (id: string) => string): string | undefined {
  const [name, field = ""] = ref.split(".");
  const s = Object.values(flow.steps).find((x) => x.name === name);
  if (!s) return undefined;
  if (s.kind === "start") return "string";
  if (s.kind === "check") return "boolean";
  if (s.kind === "each") return field === s.item ? typeOfRef(flow, s.list, block)?.replace(/\[\]$/, "") : undefined;
  if (s.kind === "agent" && !s.fields.length) return "string";
  const found = s.fields.find((f) => fieldName(f.name) === fieldName(field));
  return found ? typeOfField(found, `${block(s.id)}Answer`) : undefined;
}

const badBraces = (url: string) => /[{}]/.test(url.replace(/\{[^{}]+\.[^{}]+\}/g, ""));

function urlProblem(url: string): string | undefined {
  if (!url.trim()) return tr("api-no-url");
  const parts = splitUrl(url);
  if (!parts || !parts.host || (parts.scheme === "http" && !LOCAL.test(parts.host))) return tr("api-not-https");
  if (/[{}@\s\\]/.test(parts.host)) return tr("api-bad-host");
  if (parts.path.includes("#")) return tr("api-fragment");
  if (badBraces(url)) return tr("api-braces");
  return undefined;
}

function dataProblem(flow: Flow, s: Step): string | undefined {
  const { method, url, body } = s.api!;
  if (body && method === "GET") return tr("api-get-body");
  const known = new Map(dataFor(flow, s.id).map((d) => [d.ref, d.type]));
  const inPath = refsIn(url);
  const used = [...inPath, ...(body && "ref" in body ? [body.ref] : [])];
  if (used.some((ref) => !known.has(ref))) return tr("api-lost-data");
  if (inPath.some((ref) => !["string", "number", "choice"].includes(known.get(ref)!))) return tr("api-path-type");
  if (body && "ref" in body && !typeOfRef(flow, body.ref, () => "")) return tr("api-body-type");
  return undefined;
}

function keyProblem(s: Step): string | undefined {
  const { key, header } = s.api!;
  if (key && !apiKey(s)) return tr("api-bad-key");
  if (header && !/^[A-Za-z0-9-]+$/.test(header)) return tr("api-bad-header");
  if (header && !key) return tr("api-header-no-key");
  return undefined;
}

/** What keeps a card out of the file, as the person reads it. */
export function apiProblem(flow: Flow, s: Step): string | undefined {
  if (!s.api) return tr("api-no-url");
  return urlProblem(s.api.url) ?? dataProblem(flow, s) ?? keyProblem(s);
}
