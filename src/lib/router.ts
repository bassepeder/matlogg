import { useEffect, useMemo, useRef, useSyncExternalStore } from 'react';

const listeners = new Set<() => void>();
let stack: string[] = [];
const scrolls: number[] = [];
let index = 0;
let restoring: ResizeObserver | undefined;
// set while a form has unsaved changes
let blocker: { index: number; ask: () => boolean } | null = null;

export function hasUnsavedChanges(): boolean {
  return blocker != null;
}

function currentPath(): string {
  return location.hash.replace(/^#/, '') || '/';
}

function emit() {
  for (const l of listeners) l();
}

// The view's data is still loading here.
function restoreScroll(y: number) {
  restoring?.disconnect();
  const observer = new ResizeObserver(() => window.scrollTo(0, y));
  observer.observe(document.body);
  setTimeout(() => observer.disconnect(), 1000);
  restoring = observer;
}

const STACK_KEY = 'matlogg.stack';

// Kept across a reload.
function remember(path: string) {
  stack[index] = path;
  try {
    sessionStorage.setItem(STACK_KEY, JSON.stringify(stack));
  } catch {}
}

export function initRouter() {
  const i = (history.state as { i?: number } | null)?.i;
  index = typeof i === 'number' ? i : 0;
  if (typeof i !== 'number') history.replaceState({ i: 0 }, '');
  else {
    try {
      const saved: unknown = JSON.parse(sessionStorage.getItem(STACK_KEY) ?? '[]');
      if (Array.isArray(saved)) stack = saved;
    } catch {}
  }
  remember(currentPath());
  history.scrollRestoration = 'manual';
  window.addEventListener('touchstart', () => restoring?.disconnect(), { passive: true });
  window.addEventListener('popstate', (e) => {
    const next = (e.state as { i?: number } | null)?.i;
    // A link opened in the running app, or a typed address, arrives as a new entry without state.
    if (typeof next !== 'number') {
      scrolls[index] = scrollY;
      index++;
      stack = stack.slice(0, index);
      remember(currentPath());
      history.replaceState({ i: index }, '');
      window.scrollTo(0, 0);
      emit();
      return;
    }
    if (blocker && next < blocker.index) {
      if (!blocker.ask()) {
        history.go(blocker.index - next);
        return;
      }
      blocker = null;
    }
    scrolls[index] = scrollY;
    index = next;
    remember(currentPath());
    emit();
    restoreScroll(scrolls[index] ?? 0);
  });
}

export function push(path: string) {
  const page = path.split('?')[0] !== currentPath().split('?')[0];
  scrolls[index] = scrollY;
  restoring?.disconnect();
  index++;
  stack = stack.slice(0, index);
  remember(path);
  history.pushState({ i: index }, '', `#${path}`);
  if (page) window.scrollTo(0, 0);
  emit();
}

export function replace(path: string) {
  remember(path);
  history.replaceState({ i: index }, '', `#${path}`);
  emit();
}

export function back(fallback = '/') {
  if (blocker) {
    if (!blocker.ask()) return;
    blocker = null;
  }
  if (index > 0) history.back();
  else replace(fallback);
}

// The sheet's history entry has to go before the page is replaced.
export function closeAndReplace(path: string) {
  window.addEventListener('popstate', () => replace(path), { once: true });
  history.back();
}

export function closeAndPush(path: string) {
  window.addEventListener('popstate', () => push(path), { once: true });
  history.back();
}

export function backTo(match: (path: string) => boolean, fallback: string) {
  for (let j = index - 1; j >= 0; j--) {
    if (stack[j] != null && match(stack[j])) {
      history.go(j - index);
      return;
    }
  }
  replace(fallback);
}

// Call the returned function before navigating away after a save.
export function useConfirmLeave(dirty: boolean, message: string): () => void {
  const at = useRef(index);
  useEffect(() => {
    if (!dirty) return;
    const b = { index: at.current, ask: () => confirm(message) };
    blocker = b;
    return () => {
      if (blocker === b) blocker = null;
    };
  }, [dirty, message]);
  return () => {
    blocker = null;
  };
}

// The phone's back closes the sheet, not the page under it.
export function useBackToClose(onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    push(currentPath());
    const at = index;
    let popped = false;
    const onPop = () => {
      // Something opened on top of this one was closed.
      if (index >= at) return;
      popped = true;
      close.current();
    };
    window.addEventListener('popstate', onPop);
    return () => {
      window.removeEventListener('popstate', onPop);
      if (!popped) history.back();
    };
  }, []);
}

export const isDiaryPath = (p: string) => p === '/' || p.startsWith('/day/');

export function backToDiary(date: string) {
  backTo(isDiaryPath, `/day/${date}`);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useRoute() {
  const path = useSyncExternalStore(subscribe, currentPath);
  return useMemo(() => {
    const [pathname, search = ''] = path.split('?');
    const parts = pathname
      .split('/')
      .filter(Boolean)
      .map((p) => {
        try {
          return decodeURIComponent(p);
        } catch {
          return p;
        }
      });
    return { path, parts, query: new URLSearchParams(search) };
  }, [path]);
}
