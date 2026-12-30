// How the run is going, said once, over the board: and the question it is waiting on, if any.
import { Show, createEffect, createSignal } from "solid-js";
import { shortTokens } from "../../core/events";
import { t } from "../i18n";
import { type Run } from "./runs";

export const lasted = (ms: number) => (ms < 1000 ? `${ms} ms` : ms < 60_000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.floor(ms / 60_000)}:${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")} min`);
export const money = (usd: number) => `$${usd < 0.1 ? usd.toFixed(3) : usd.toFixed(2)}`;

export function RunBar(props: { run: Run; stop: () => void; answer: (approved: boolean) => void; forget: () => void }) {
  const [now, setNow] = createSignal(Date.now());
  createEffect(() => props.run.until === null, (going) => {
    if (!going) return;
    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(tick);
  });
  const over = () => props.run.live.over;
  const state = () => (props.run.until === null ? "running" : props.run.stopped ? "stopped" : over()?.ok ? "done" : "failed");
  const facts = () => [
    lasted(Math.max(0, (props.run.until ?? now()) - props.run.from)),
    props.run.live.cost ? money(props.run.live.cost) : "",
    over()?.tokens && !props.run.dry ? `${shortTokens(over()!.tokens)} tokens` : "",
  ].filter(Boolean).join(" · ");
  return (
    <div class="sb-bar" data-state={state()} role="status">
      <Show when={props.run.live.asked} keyed>{(asked) => (
        <div class="sb-bar__ask">
          <b>{asked.message}</b>
          <pre>{asked.data}</pre>
          <div><button type="button" class="button" onClick={() => props.answer(false)}>{t("sb-reject")}</button><button type="button" class="button button--primary" onClick={() => props.answer(true)}>{t("sb-approve")}</button></div>
        </div>
      )}</Show>
      <div class="sb-bar__line">
        <i />
        <span><b>{t(`sb-run-${state()}`)}</b>{props.run.dry ? ` · ${t("sb-run-rehearsal")}` : ""} · {facts()}</span>
        <Show when={props.run.until === null} fallback={<button type="button" class="sb-quiet" onClick={props.forget}>{t("sb-run-clear")}</button>}>
          <button type="button" class="sb-quiet" onClick={props.stop}>{t("sb-run-stop")}</button>
        </Show>
      </div>
      <Show when={over()?.error}><p class="sb-bar__error">{over()!.error}</p></Show>
    </div>
  );
}
