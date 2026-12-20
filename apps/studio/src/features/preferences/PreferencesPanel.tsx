import { setStartup, startup, type Startup } from "../../state/settings";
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
              <Button size="sm" variant={startup() === choice.value ? "primary" : "secondary"} onClick={() => setStartup(choice.value)}>{choice.label}</Button>
            ))}
          </div>
        </div>
        <p class="preferences__note">Saved on this computer. Nothing is sent anywhere.</p>
      </Panel>
    </aside>
  );
}
