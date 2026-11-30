// Runs once when the server starts, before it handles requests.
// On Cloudflare Containers it restores the database from R2 and starts backups
// (see lib/server/backup.ts); elsewhere it does nothing.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { restoreBackup, startBackups } = await import('./lib/server/backup');
  await restoreBackup();
  startBackups();
}
