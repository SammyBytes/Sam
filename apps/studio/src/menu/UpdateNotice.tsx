import { Show } from "solid-js";
import { t } from "./i18n";
import { busy } from "./running";
import { downloaded, failed, newer, setNewer, update, updating } from "./update";

export function UpdateNotice() {
  // opening the app again would cut off the agents of a run
  const running = () => busy().length > 0;
  return (
    <Show when={newer()}>
      {(version) => (
        <aside class="update" role="status">
          <p>{t("update-ready", { version: version() })}</p>
          <Show when={running()}><small>{t("update-running")}</small></Show>
          <Show when={failed()}><small>{t("update-failed")}</small></Show>
          <span>
            <button type="button" class="button button--primary" disabled={running() || updating()} onClick={() => void update()}>{t(updating() ? "update-installing" : downloaded() ? "update-restart" : "update-now")}</button>
            <Show when={!updating()}><button type="button" class="link" onClick={() => setNewer(null)}>{t("update-later")}</button></Show>
          </span>
        </aside>
      )}
    </Show>
  );
}
