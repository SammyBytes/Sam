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
};

export function Field(props: FieldProps) {
  const note = () => props.error ?? props.hint;
  return (
    <div class={["s-field", { "s-field--error": !!props.error }]}>
      <label class={["s-field__label", { "s-field__label--hidden": props.hideLabel }]} for={props.id}>{props.label}</label>
      <input
        id={props.id}
        class="s-field__input"
        value={props.value ?? ""}
        placeholder={props.placeholder}
        disabled={props.disabled}
        aria-invalid={props.error ? "true" : undefined}
        aria-describedby={note() ? `${props.id}-note` : undefined}
        onInput={(e) => props.onInput?.(e.currentTarget.value)}
      />
      {note() && <p class="s-field__note" id={`${props.id}-note`}>{note()}</p>}
    </div>
  );
}
