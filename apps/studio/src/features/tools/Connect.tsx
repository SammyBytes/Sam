// Connecting one service: what is needed of the person, what will happen, and one button.
import { createSignal, Show } from "solid-js";
import { notice } from "../../core/mcp/confirm";
import { custom, type Entry } from "../../core/mcp/catalog";
import { connect, type Offered } from "../../core/mcp/connect";
import { tokenKey } from "../../core/mcp/problems";
import { disk } from "../../state/disk";
import { saveEnv } from "../../state/env";
import { flow, project } from "../../state/store";
import { flowName } from "../../state/disk";
import { tr } from "../../i18n";

export function Connect(props: { entry?: Entry; onDone: (offered: Offered) => void; onBack: () => void }) {
  const [key, setKey] = createSignal("");
  const [folder, setFolder] = createSignal("");
  const [where, setWhere] = createSignal("");
  const [asks, setAsks] = createSignal(false);
  const [busy, setBusy] = createSignal(false);
  const [failed, setFailed] = createSignal("");

  const draft = () => (props.entry ? props.entry.server(folder()) : custom(where(), asks()));
  const needsKey = () => Boolean(draft().token);
  const ready = () => (props.entry ? !props.entry.folder || Boolean(folder()) : Boolean(where().trim())) && (!needsKey() || Boolean(key().trim()));
  const happens = () => {
    const server = { ...draft(), tools: [] };
    return server.command || (server.url && URL.canParse(server.url)) ? notice(server) : "";
  };
  const go = async () => {
    setBusy(true);
    setFailed("");
    try {
      const server = draft();
      if (server.token) {
        const problem = await saveEnv(tokenKey(server), key().trim());
        if (problem) throw new Error(problem);
      }
      props.onDone(await connect(flow(), project!, flowName, server));
    } catch (error) {
      setFailed(error instanceof Error ? error.message : String(error));
    }
    setBusy(false);
  };

  return (
    <div class="tools__connect">
      <button type="button" class="tools__back" onClick={props.onBack}>← {tr("tools-back")}</button>
      <h3>{props.entry ? tr(`tools-${props.entry.id}`) : tr("tools-other")}</h3>
      <p class="help">{props.entry ? tr(`tools-${props.entry.id}-text`) : tr("tools-other-text")}</p>
      <Show when={!props.entry}>
        <label class="tools__row">{tr("tools-where")}<input placeholder="https://example.com/mcp" value={where()} onInput={(e) => setWhere(e.currentTarget.value)} /></label>
        <label class="tools__check"><input type="checkbox" checked={asks()} onChange={(e) => setAsks(e.currentTarget.checked)} />{tr("tools-asks-key")}</label>
      </Show>
      <Show when={props.entry?.folder}>
        <div class="tools__row">{tr("tools-folder")}
          <button type="button" class="top__button" onClick={async () => setFolder((await disk()?.pickFolder()) ?? folder())}>{folder() || tr("tools-pick-folder")}</button>
        </div>
      </Show>
      <Show when={needsKey()}>
        <label class="tools__row">{tr("tools-key")}<input type="password" autocomplete="off" value={key()} onInput={(e) => setKey(e.currentTarget.value)} /></label>
        <Show when={props.entry?.keys}><a href={props.entry!.keys} target="_blank" rel="noreferrer">{tr("tools-get-key", { service: props.entry!.title })}</a></Show>
        <p class="help">{tr("tools-key-kept")}</p>
      </Show>
      <Show when={happens()}><p class="tools__notice">{happens()}</p></Show>
      <Show when={failed()}><p class="help help--warn" role="alert">{tr("tools-failed", { why: failed() })}</p></Show>
      <button type="button" class="top__run" disabled={!ready() || busy()} onClick={() => void go()}>{busy() ? tr("tools-connecting") : tr("tools-connect")}</button>
    </div>
  );
}
