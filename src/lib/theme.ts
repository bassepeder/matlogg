export type Theme = 'auto' | 'light' | 'dark';

const STORAGE_KEY = 'matlogg.theme';
const COLORS = { light: '#f4f5f2', dark: '#0e1110' } as const;

export function getTheme(): Theme {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (v === 'light' || v === 'dark') return v;
  } catch {}
  return 'auto';
}

const DARK_QUERY = '(prefers-color-scheme: dark)';

function resolvedTheme(theme: Theme = getTheme()): 'light' | 'dark' {
  if (theme !== 'auto') return theme;
  return typeof matchMedia === 'function' && matchMedia(DARK_QUERY).matches ? 'dark' : 'light';
}

// Some Android browsers ignore `media` on the theme-color tag.
export function applyTheme(theme: Theme = getTheme()) {
  const root = document.documentElement;
  if (theme === 'auto') delete root.dataset.theme;
  else root.dataset.theme = theme;
  const metas = document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]');
  metas.forEach((m, i) => i > 0 && m.remove());
  let meta = metas[0];
  if (!meta) {
    meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.append(meta);
  }
  meta.removeAttribute('media');
  meta.content = COLORS[resolvedTheme(theme)];
}

export function watchSystemTheme() {
  if (typeof matchMedia !== 'function') return;
  matchMedia(DARK_QUERY).addEventListener('change', () => {
    if (getTheme() === 'auto') applyTheme('auto');
  });
}

export function setTheme(theme: Theme) {
  try {
    if (theme === 'auto') localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
  applyTheme(theme);
}
