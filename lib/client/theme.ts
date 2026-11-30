// Light / dark theme: follows the device until the person picks one with the toggle;
// the pick is remembered in this browser and applied before first paint (no flash).
export type Theme = 'light' | 'dark';
export const THEME_KEY = 'saathi-theme';

/** Inline <head> script: applies a saved theme before the page paints. */
export const earlyThemeScript = () =>
  `try{var t=localStorage.getItem(${JSON.stringify(THEME_KEY)});if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}`;

/** The theme on screen now: the saved pick, else the device setting. */
export function currentTheme(): Theme {
  const set = document.documentElement.getAttribute('data-theme');
  if (set === 'light' || set === 'dark') return set;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(t: Theme): void {
  document.documentElement.setAttribute('data-theme', t);
  try { localStorage.setItem(THEME_KEY, t); } catch { /* private mode: this page only */ }
  const meta = document.querySelector('meta[name="theme-color"]:not([media])') ?? Object.assign(document.createElement('meta'), { name: 'theme-color' });
  meta.setAttribute('content', t === 'dark' ? '#1F2D27' : '#FAFCF8');
  if (!meta.parentNode) document.head.appendChild(meta);
}
