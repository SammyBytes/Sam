/** The same way out, in the same corner, for every panel and dialog that has no button of its own. */
export function Close(props: { label: string; onClick: () => void }) {
  return (
    <button type="button" class="close" aria-label={props.label} title={`${props.label} (Esc)`} onClick={() => props.onClick()}>
      <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
  );
}
