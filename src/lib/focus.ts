// The autoFocus attribute isn't enough, because browsers only honour it once per page load
// and this app never reloads. Use it as ref={focusOnMount}.
export function focusOnMount(el: HTMLElement | null): void {
  el?.focus();
}
