// Browsers only honour autoFocus once per page load.
export function focusOnMount(el: HTMLElement | null): void {
  el?.focus();
}
