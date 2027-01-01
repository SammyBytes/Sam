// One thing an agent may do: a switch with what it means.

export function Permission(props: { title: string; text: string; on: boolean; disabled?: boolean; onChange?: (on: boolean) => void }) {
  return (
    <label class="permit" data-on={props.on ? "" : undefined} data-disabled={props.disabled ? "" : undefined}>
      <span><b>{props.title}</b><small>{props.text}</small></span>
      <input type="checkbox" role="switch" aria-label={props.title} checked={props.on} disabled={props.disabled} onChange={(e) => props.onChange?.(e.currentTarget.checked)} />
    </label>
  );
}
