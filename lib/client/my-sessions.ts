// The sessions (children) that used Saathi on this device, so the parents page can
// show only them. Kept in this browser; never sent anywhere except /api/report.
const KEY = 'saathi-my-sessions';
const MAX = 30;

export function mySessions(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, MAX) : [];
  } catch { return []; }
}

export function rememberSession(id: string | null | undefined): void {
  if (!id) return;
  try {
    const list = mySessions().filter((x) => x !== id);
    localStorage.setItem(KEY, JSON.stringify([id, ...list].slice(0, MAX)));
  } catch { /* storage blocked */ }
}
