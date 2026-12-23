/** The search field on screen, so Ctrl K can reach it. */
let field: HTMLInputElement | undefined;
export const bindSearch = (el: HTMLInputElement) => (field = el);
export const focusSearch = () => setTimeout(() => field?.isConnected && field.focus(), 0);
