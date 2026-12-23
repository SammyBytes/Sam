import { For } from "solid-js";
import { LANGUAGES, language, setLanguage, t } from "../../i18n";
import { autosave, LAYOUTS, MAX_RUNS, maxRuns, menuLayout, setAutosave, setMaxRuns, setMenuLayout, setStartup, startup } from "../../state/settings";
import { Button, Panel } from "../../ui";
import "./preferences.css";

/** One choice among a few: the chosen one is the filled button. */
function Choice(props: { chosen: boolean; label: string; onClick: () => void }) {
  return <Button size="sm" variant={props.chosen ? "primary" : "secondary"} pressed={props.chosen} onClick={props.onClick}>{props.label}</Button>;
}

/** The app's preferences. They are stored on this machine only. */
export function PreferencesPanel(props: { onClose: () => void }) {
  return (
    <aside class="preferences" aria-label={t("preferences-title")}>
      <Panel title={t("preferences-title")} actions={<Button size="sm" variant="ghost" icon="x" label={t("preferences-close")} onClick={props.onClose} />}>
        <div class="preferences__group" role="group" aria-labelledby="pref-language">
          <h3 class="preferences__label" id="pref-language">{t("preferences-language")}</h3>
          <div class="preferences__choices">
            <For each={LANGUAGES}>{([id, label]) => <Choice chosen={language() === id} label={label} onClick={() => setLanguage(id)} />}</For>
          </div>
          <p class="preferences__note">{t("preferences-language-note")}</p>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-layout">
          <h3 class="preferences__label" id="pref-layout">{t("preferences-layout")}</h3>
          <div class="preferences__choices">
            <For each={LAYOUTS}>{(id) => <Choice chosen={menuLayout() === id} label={`${t(`layout-${id}`)}`} onClick={() => setMenuLayout(id)} />}</For>
          </div>
          <p class="preferences__note">Ctrl Shift 1, 2, 3</p>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-startup">
          <h3 class="preferences__label" id="pref-startup">{t("preferences-startup")}</h3>
          <div class="preferences__choices">
            <Choice chosen={startup() === "empty"} label={t("startup-empty")} onClick={() => setStartup("empty")} />
            <Choice chosen={startup() === "last"} label={t("startup-last")} onClick={() => setStartup("last")} />
          </div>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-autosave">
          <h3 class="preferences__label" id="pref-autosave">{t("preferences-saving")}</h3>
          <div class="preferences__choices">
            <Choice chosen={autosave()} label={t("saving-auto")} onClick={() => setAutosave(true)} />
            <Choice chosen={!autosave()} label={t("saving-manual")} onClick={() => setAutosave(false)} />
          </div>
          <p class="preferences__note">{t("preferences-saving-note")}</p>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-runs">
          <h3 class="preferences__label" id="pref-runs">{t("preferences-runs")}</h3>
          <div class="preferences__choices">
            {Array.from({ length: MAX_RUNS }, (_, i) => i + 1).map((n) => <Choice chosen={maxRuns() === n} label={String(n)} onClick={() => setMaxRuns(n)} />)}
          </div>
          <p class="preferences__note">{t("preferences-runs-note")}</p>
        </div>
        <p class="preferences__note">{t("preferences-local")}</p>
      </Panel>
    </aside>
  );
}
