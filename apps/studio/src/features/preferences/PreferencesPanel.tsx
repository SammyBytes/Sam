import { autosave, MAX_RUNS, setAutosave, maxRuns, setMaxRuns, setStartup, startup, type Startup } from "../../state/settings";
import { Button, Panel } from "../../ui";
import "./preferences.css";

const CHOICES: { value: Startup; label: string }[] = [
  { value: "empty", label: "Start empty" },
  { value: "last", label: "Reopen last flow" },
];

/** The app's preferences. They are stored on this machine only. */
export function PreferencesPanel(props: { onClose: () => void }) {
  return (
    <aside class="preferences" aria-label="Preferences">
      <Panel title="Preferences" actions={<Button size="sm" variant="ghost" icon="x" label="Close preferences" onClick={props.onClose} />}>
        <div class="preferences__group" role="group" aria-labelledby="pref-startup">
          <h3 class="preferences__label" id="pref-startup">When Sam Studio starts</h3>
          <div class="preferences__choices">
            {CHOICES.map((choice) => (
              <Button size="sm" variant={startup() === choice.value ? "primary" : "secondary"} pressed={startup() === choice.value} onClick={() => setStartup(choice.value)}>{choice.label}</Button>
            ))}
          </div>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-autosave">
          <h3 class="preferences__label" id="pref-autosave">Saving changes</h3>
          <div class="preferences__choices">
            <Button size="sm" variant={autosave() ? "primary" : "secondary"} pressed={autosave()} onClick={() => setAutosave(true)}>Automatically</Button>
            <Button size="sm" variant={autosave() ? "secondary" : "primary"} pressed={!autosave()} onClick={() => setAutosave(false)}>When I press Save</Button>
          </div>
          <p class="preferences__note">A change that would break the flow is never saved.</p>
        </div>
        <div class="preferences__group" role="group" aria-labelledby="pref-runs">
          <h3 class="preferences__label" id="pref-runs">Runs at the same time</h3>
          <div class="preferences__choices">
            {Array.from({ length: MAX_RUNS }, (_, i) => i + 1).map((n) => (
              <Button size="sm" variant={maxRuns() === n ? "primary" : "secondary"} pressed={maxRuns() === n} onClick={() => setMaxRuns(n)}>{String(n)}</Button>
            ))}
          </div>
          <p class="preferences__note">Each is a process and, with real agents, a bill: keep it low.</p>
        </div>
        <p class="preferences__note">Saved on this computer. Nothing is sent anywhere.</p>
      </Panel>
    </aside>
  );
}
