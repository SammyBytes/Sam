// The question asked before agents change provider: who, what goes along and what cannot.

import { createMemo, createSignal, For, Show } from "solid-js";
import { Mark } from "./agent-parts";
import { losses, migrate, modelFor, modelName } from "./migrate";
import { PROVIDERS, providerOf, type ProviderId } from "./providers";
import { say } from "./actions";
import { change, flow, now } from "./state";

type Move = { ids: string[]; to: ProviderId | null };
export const [move, setMove] = createSignal<Move | null>(null);

function apply(ids: string[], to: ProviderId): void {
  change((f) => migrate(f, ids, to));
  setMove(null);
  say(`${ids.length === 1 ? "Ahora lo hace" : `${ids.length} agentes pasan a`} ${providerOf(to).title}.`, true);
}
/** One agent with nothing to lose moves at once; anything else is asked about first. */
export function requestMove(ids: string[], to: ProviderId | null): void {
  const moving = ids.filter((id) => now().steps[id]?.kind === "agent" && now().steps[id]!.provider !== to);
  if (!moving.length) return say(to ? `Ya lo hace ${providerOf(to).title}.` : "Todavía no hay agentes.");
  if (to && ids.length === 1 && losses(now(), moving, to).length === 0) return apply(moving, to);
  setMove({ ids: moving, to });
}

/** The providers as buttons with their logos. */
export function Destinations(props: { not?: ProviderId; on?: ProviderId | null; onPick: (to: ProviderId) => void }) {
  return (
    <div class="dest" role="group" aria-label="Pasar a otro proveedor">
      <For each={PROVIDERS.filter((p) => p.id !== props.not).map((p) => p.id)}>
        {(id) => <button type="button" title={providerOf(id).title} aria-label={providerOf(id).title} aria-pressed={props.on === id ? "true" : "false"} onClick={() => props.onPick(id)}><Mark id={id} /></button>}
      </For>
    </div>
  );
}

export function MoveSheet() {
  return (
    <Show when={move()}>
      {(m) => {
        const [every, setEvery] = createSignal(false);
        const agents = () => Object.values(flow().steps).filter((s) => s.kind === "agent");
        /** The others that are on the same provider as the one being moved. */
        const siblings = createMemo(() => (m().ids.length === 1 ? agents().filter((s) => s.provider === flow().steps[m().ids[0]!]?.provider).map((s) => s.id) : []));
        const ids = createMemo(() => (every() ? siblings() : m().ids).filter((id) => flow().steps[id]?.provider !== m().to));
        const lost = createMemo(() => (m().to ? losses(flow(), ids(), m().to!) : []));
        return (
          <div class="scrim" onClick={() => setMove(null)}>
            <div class="sheet move" role="dialog" aria-label="Cambiar de proveedor" onClick={(e) => e.stopPropagation()}>
              <h2>{m().to ? `Pasar a ${providerOf(m().to!).title}` : "¿A qué proveedor?"}</h2>
              <Destinations on={m().to} onPick={(to) => setMove({ ids: m().ids, to })} />
              <Show when={siblings().length > 1}>
                <div class="seg" role="group" aria-label="Cuáles">
                  <button type="button" aria-pressed={every() ? "false" : "true"} onClick={() => setEvery(false)}>Solo {flow().steps[m().ids[0]!]?.name}</button>
                  <button type="button" aria-pressed={every() ? "true" : "false"} onClick={() => setEvery(true)}>Los {siblings().length} de {providerOf(flow().steps[m().ids[0]!]!.provider).title}</button>
                </div>
              </Show>
              <Show when={m().to}>
                {(to) => (
                  <>
                    <ul class="move__who">
                      <For each={ids()}>
                        {(id) => <Show when={flow().steps[id]}>{(s) => <li><Mark id={s().provider} /><b>{s().name}</b><span>{modelName(s().provider, s().model)}</span><i>→</i><Mark id={to()} /><span>{modelName(to(), modelFor(s(), to()))}</span></li>}</Show>}
                      </For>
                    </ul>
                    <p class="move__keep">✓ Se quedan igual las instrucciones, lo que responde, las conexiones y las decisiones.</p>
                    <Show when={lost().length > 0}>
                      <section class="move__lost">
                        <h3>No se puede llevar a {providerOf(to()).title}</h3>
                        <For each={lost()}>{(l) => <p><b>{l.what}</b> <small>{l.who.join(", ")}</small><br />{l.why}</p>}</For>
                      </section>
                    </Show>
                  </>
                )}
              </Show>
              <footer>
                <button type="button" class="top__button" onClick={() => setMove(null)}>Cancelar</button>
                <button type="button" class="top__run" disabled={!m().to || !ids().length} onClick={() => apply(ids(), m().to!)}>{lost().length ? "Cambiar de todos modos" : "Cambiar"}</button>
              </footer>
            </div>
          </div>
        );
      }}
    </Show>
  );
}
