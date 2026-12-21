import "./field.css";

export type FieldProps = {
  id: string;
  label: string;
  /** Keep the label for screen readers but do not show it (a field that explains itself, like in a toolbar). */
  hideLabel?: boolean;
  value?: string;
  placeholder?: string;
  hint?: string;
  /** When set, the field is invalid and this text says how to fix it. */
  error?: string;
  disabled?: boolean;
  onInput?: (value: string) => void;
  /** Called when the person is done with the field (Enter in a one-line field, or moving out of it), not on every key. */
  onChange?: (value: string) => void;
  /** A taller box for longer text. */
  multiline?: boolean;
};

export function Field(props: FieldProps) {
  const note = () => props.error ?? props.hint;
  return (
    <div class={["s-field", { "s-field--error": !!props.error }]}>
      <label class={["s-field__label", { "s-field__label--hidden": props.hideLabel }]} for={props.id}>{props.label}</label>
      {props.multiline ? (
        <textarea
          id={props.id}
          class="s-field__input s-field__input--long"
          value={props.value ?? ""}
          placeholder={props.placeholder}
          disabled={props.disabled}
          rows={4}
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={note() ? `${props.id}-note` : undefined}
          onInput={(e) => props.onInput?.(e.currentTarget.value)}
          onChange={(e) => props.onChange?.(e.currentTarget.value)}
        />
      ) : (
        <input
          id={props.id}
          class="s-field__input"
          value={props.value ?? ""}
          placeholder={props.placeholder}
          disabled={props.disabled}
          aria-invalid={props.error ? "true" : undefined}
          aria-describedby={note() ? `${props.id}-note` : undefined}
          onInput={(e) => props.onInput?.(e.currentTarget.value)}
          onChange={(e) => props.onChange?.(e.currentTarget.value)}
        />
      )}
      {note() && <p class="s-field__note" id={`${props.id}-note`}>{note()}</p>}
    </div>
  );
}
