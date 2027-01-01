// Who does the step: the providers in a thin list, their models as small squares, and what the chosen one means.
// One field searches every provider's models and takes a name none of them lists.

import { For, Show, createSignal, untrack } from "solid-js";
import { type Model, PROVIDERS, type ProviderId, levelsOf, atLevel, oneEach, parts, providerOf } from "../../../core/providers";
import { envState, missingFor } from "../../../state/env";
import { keychain } from "../../../state/keys";
import { Mark } from "../../../ui/Mark";
import { requestMove } from "../../providers/move";
import { blockOf, choose, given, modelsOf } from "../../../state/connect";
import { ConnectionSection } from "./ConnectionSection";
import { useStep, type Can } from "../shared";
import { tr } from "../../../i18n";

const KINDS = ["agent", "cloud", "own"] as const;
type Kind = (typeof KINDS)[number];
const kindOf = (id: ProviderId): Kind => (providerOf(id).local ? "agent" : id === "ollama" ? "own" : "cloud");

const TIERS = ["fast", "balanced", "best", "strong"] as const;
const ICON: Record<string, string> = {
  fast: "M13 3L5 14h6l-1 7 8-11h-6z",
  balanced: "M12 4v16M7 20h10M5 8h14M5 8l-2 6h4zM19 8l-2 6h4z",
  best: "M6 4h12l3 5-9 11L3 9zM3 9h18",
  strong: "M12 3l3 6 6 1-4.5 4 1 6L12 17l-5.5 3 1-6L3 10l6-1z",
  own: "M12 12a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0",
};
const icon = (d: string) => <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={d} /></svg>;
const tierOf = (m: Model): string => (TIERS.includes(m.tier as (typeof TIERS)[number]) ? m.tier! : "own");
/** A tool's own choice goes by what it is, not by its id. */
const title = (m: Model): string => (m.id === "default" ? tr("model-in-use") : parts(m).name + (m.level || !parts(m).tag ? "" : ` ${parts(m).tag}`));
const STEP = 60;

export function WhoSection(props: { id: string; can?: Can }) {
  const { step, set } = useStep(() => props.id);
  const provider = () => providerOf(step().provider);
  const [view, setView] = createSignal<ProviderId>(untrack(() => step().provider));
  const [query, setQuery] = createSignal("");
  const [tier, setTier] = createSignal("");
  const [shown, setShown] = createSignal(STEP);
  /** In a `.sb` an agent can be given a model over HTTP; another program on this computer, not yet. */
  const file = () => Boolean(props.can);
  const http = () => file() && Boolean(given()) && !provider().local;
  const decided = () => file() && !props.can!.has("model");
  const open = (id: ProviderId) => !file() || id === step().provider || (Boolean(given()) && !providerOf(id).local && Boolean(blockOf(given()!, id)));
  /** A model a local agent takes from a variable stays; over HTTP it is chosen in the connection. */
  const fixed = (id: ProviderId) => decided() && (!given() || providerOf(id).local);
  const list = () => (PROVIDERS.some((p) => p.id === view()) ? view() : step().provider);
  const typed = () => query().trim().replace(/["\\\s]/g, "");

  const found = () => {
    const words = query().trim().toLowerCase();
    return (words ? PROVIDERS.map((p) => p.id) : [list()]).flatMap((id) => oneEach(modelsOf(id)).map((m) => ({ id, m })))
      .filter(({ id, m }) => (!words || `${title(m)} ${m.id} ${providerOf(id).title}`.toLowerCase().includes(words)) && (!tier() || tierOf(m) === tier()));
  };
  const chosen = () => modelsOf(step().provider).find((m) => m.id === step().model);
  const isOn = (id: ProviderId, m: Model) => id === step().provider && (m.id === step().model || Boolean(m.level && m.short === chosen()?.short));
  const pick = (id: ProviderId, model: string) => {
    if (fixed(id) || !open(id)) return;
    // what is picked is what is meant, not the variable that held the model
    if (given() && !providerOf(id).local) choose(id, { modelEnv: null });
    if (id === step().provider) set({ model });
    else if (file()) set({ provider: id, model });
    else requestMove([props.id], id, model);
  };
  const levels = () => (chosen()?.level ? levelsOf(modelsOf(step().provider), chosen()!.short) : []);
  /** Whether its key is saved; unknown outside the window that holds the keychain. */
  const keyed = (id: ProviderId): boolean | null => (keychain() && envState() && providerOf(id).env.some((v) => !v.optional) ? missingFor(id).length === 0 : null);

  return (
    <section class="who" data-http={http() ? "" : undefined} style={{ "--mark": provider().color }}>
      <h3>{tr("who-title")}</h3>
      <div class="who__tools">
        <input class="who__find" aria-label={tr("find-model")} placeholder={tr("who-find")} value={query()} onInput={(e) => { setQuery(e.currentTarget.value); setShown(STEP); }} />
        <div class="who__tiers" role="group" aria-label={tr("who-filter")}>
          <button type="button" aria-pressed={tier() ? "false" : "true"} onClick={() => setTier("")}>{tr("who-all")}</button>
          <For each={TIERS}>{(t) => <button type="button" aria-pressed={tier() === t ? "true" : "false"} onClick={() => { setTier(t); setShown(STEP); }}>{tr(`tier-${t}`)}</button>}</For>
        </div>
      </div>
      <Show when={fixed(step().provider)}><p class="help help--warn who__note">{tr("who-decided")}</p></Show>
      <Show when={file() && !decided()}><p class="help who__note">{tr("who-in-file", { who: provider().title })}</p></Show>
      <div class="who__cols">
        <nav class="who__list" aria-label={tr("move-provider")}>
          <For each={KINDS}>{(kind) => (
            <>
              <h4>{tr(`who-kind-${kind}`)}</h4>
              <For each={PROVIDERS.filter((p) => kindOf(p.id) === kind).map((p) => p.id)}>{(id) => (
                <button type="button" aria-pressed={!query() && list() === id ? "true" : "false"} data-off={open(id) ? undefined : ""} onClick={() => { setView(id); setQuery(""); setShown(STEP); }}>
                  <Mark id={id} />
                  <b>{providerOf(id).title}</b>
                  <Show when={keyed(id) !== null}><i data-ok={keyed(id) ? "" : undefined} title={tr(keyed(id) ? "who-key-saved" : "missing-key")} /></Show>
                  <small>{oneEach(modelsOf(id)).length}</small>
                </button>
              )}</For>
            </>
          )}</For>
        </nav>
        <div class="who__models">
          <h4>{query().trim() ? tr("who-everywhere") : providerOf(list()).title} · {found().length}</h4>
          <div class="who__tiles" role="radiogroup" aria-label={tr("model")}>
            <For each={found().slice(0, shown())}>{({ id, m }) => (
              <button type="button" role="radio" aria-checked={isOn(id, m) ? "true" : "false"} disabled={fixed(id) || !open(id)} title={m.id} onClick={() => pick(id, m.level ? atLevel(modelsOf(id), m.short, chosen()?.level).id : m.id)}>
                {icon(ICON[tierOf(m)]!)}<b>{title(m)}</b><small>{query().trim() ? providerOf(id).title : m.level || !m.label ? providerOf(id).title : m.label}</small>
              </button>
            )}</For>
          </div>
          <Show when={file() && !query().trim() && !found().length && open(list()) && list() !== step().provider}>
            <button type="button" class="who__more" onClick={() => pick(list(), "")}>{tr("conn-use")}</button>
          </Show>
          <Show when={found().length > shown()}><button type="button" class="who__more" onClick={() => setShown(shown() + STEP)}>{tr("who-more", { n: found().length - shown() })}</button></Show>
          <Show when={typed() && !fixed(open(list()) ? list() : step().provider) && !modelsOf(list()).some((m) => m.id === typed())}>
            <button type="button" class="who__more" onClick={() => { pick(open(list()) ? list() : step().provider, typed()); setQuery(""); }}>{tr("who-use-typed", { model: typed(), who: providerOf(open(list()) ? list() : step().provider).title })}</button>
          </Show>
        </div>
        <aside class="who__about" aria-label={tr("who-chosen")}>
          <div><Mark id={step().provider} /><span><b>{fixed(step().provider) ? tr("who-from-file") : chosen() ? title(chosen()!) : step().model || tr(http() ? "conn-no-model" : "model-in-use")}</b><small>{provider().title}</small></span></div>
          <dl>
            <div><dt>{tr("who-runs")}</dt><dd>{tr(`who-kind-${kindOf(step().provider)}`)}</dd></div>
            <div><dt>{tr("who-files")}</dt><dd>{tr(provider().canWrite ? "who-files-may" : "who-files-no")}</dd></div>
            <Show when={!http() && keyed(step().provider) !== null}><div><dt>{tr("key")}</dt><dd>{tr(keyed(step().provider) ? "who-key-saved" : "missing-key")}</dd></div></Show>
            <Show when={chosen() && tierOf(chosen()!) !== "own"}><div><dt>{tr("who-good")}</dt><dd>{tr(`who-good-${tierOf(chosen()!)}`)}</dd></div></Show>
          </dl>
          <Show when={levels().length > 1}>
            <h4>{tr("who-effort")}</h4>
            <div class="who__tiers" role="group" aria-label={tr("who-effort")}>
              <For each={levels()}>{(m) => <button type="button" aria-pressed={m.id === step().model ? "true" : "false"} disabled={decided()} onClick={() => set({ model: m.id })}>{m.level}</button>}</For>
            </div>
          </Show>
          <Show when={http()}><ConnectionSection id={props.id} provider={step().provider} /></Show>
        </aside>
      </div>
    </section>
  );
}
