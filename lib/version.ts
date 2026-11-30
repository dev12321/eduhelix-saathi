// The build's version, shown in a corner of every page and in /api/status, so a new
// deploy is easy to confirm. Values are fixed at build time (see next.config.ts);
// the commit is passed in with --build-arg SAATHI_COMMIT=$(git rev-parse --short HEAD).
type Env = Record<string, string | undefined>;

export interface VersionInfo { version: string; commit: string | null; built: string | null; label: string }

export function versionInfo(env: Env = {
  NEXT_PUBLIC_SAATHI_VERSION: process.env.NEXT_PUBLIC_SAATHI_VERSION,
  NEXT_PUBLIC_SAATHI_COMMIT: process.env.NEXT_PUBLIC_SAATHI_COMMIT,
  NEXT_PUBLIC_SAATHI_BUILT: process.env.NEXT_PUBLIC_SAATHI_BUILT,
}): VersionInfo {
  const version = env.NEXT_PUBLIC_SAATHI_VERSION || 'dev';
  const commit = env.NEXT_PUBLIC_SAATHI_COMMIT?.trim().slice(0, 7) || null;
  const built = env.NEXT_PUBLIC_SAATHI_BUILT || null;
  let when = '';
  if (built && !Number.isNaN(Date.parse(built))) {
    const d = new Date(built);
    const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short' }).format(d);
    const time = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(d);
    when = `${date}, ${time} IST`;
  }
  const label = [`v${version}`, commit, when].filter(Boolean).join(' · ');
  return { version, commit, built, label };
}
