import { createSignal } from "solid-js";
import { losses, migrate } from "../../core/migrate";
import { type ProviderId, providerOf } from "../../core/providers";
import { change, now } from "../../state/store";
import { say } from "../../state/ui";
import { tr } from "../../i18n";

type Move = { ids: string[]; to: ProviderId | null };

export const [move, setMove] = createSignal<Move | null>(null);

export function apply(ids: string[], to: ProviderId): void {
  change((f) => migrate(f, ids, to));
  setMove(null);
  say(ids.length === 1 ? tr("now-does-it", { who: providerOf(to).title }) : tr("n-move", { n: ids.length, who: providerOf(to).title }), true);
}

/** One agent with nothing to lose moves at once; anything else is asked about first. */
export function requestMove(ids: string[], to: ProviderId | null): void {
  const moving = ids.filter((id) => now().steps[id]?.kind === "agent" && now().steps[id]!.provider !== to);
  if (!moving.length) return say(to ? tr("already-does", { who: providerOf(to).title }) : tr("no-agents-yet"));
  if (to && ids.length === 1 && losses(now(), moving, to).length === 0) return apply(moving, to);
  setMove({ ids: moving, to });
}
