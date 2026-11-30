// Keeps the database safe on a host whose disk is wiped on restart (Cloudflare
// Containers). When SAATHI_BACKUP_URL is set (the Worker maps it to an R2 bucket):
// on start, the last copy is restored before the database opens; afterwards a
// consistent copy (VACUUM INTO) is uploaded whenever something changed.
// Off when the variable is not set (docker compose, local runs). Never throws.
import fs from 'node:fs';
import path from 'node:path';
import { dataDir, db } from './db';

const target = () => process.env.SAATHI_BACKUP_URL?.trim() || '';
let lastUploaded = -1;

/** Restores the last uploaded copy if this container has no database yet. */
export async function restoreBackup(): Promise<void> {
  const url = target();
  if (!url) return;
  const file = path.join(dataDir(), 'saathi.db');
  if (fs.existsSync(file)) return; // this container's own copy is newer
  try {
    const r = await fetch(url, { cache: 'no-store' });
    if (r.status === 404) { console.log('[backup] no copy yet: starting with an empty database'); return; }
    if (!r.ok) { console.warn(`[backup] restore failed: HTTP ${r.status}`); return; }
    const bytes = new Uint8Array(await r.arrayBuffer());
    if (Buffer.from(bytes.slice(0, 15)).toString() !== 'SQLite format 3') { console.warn('[backup] restore skipped: not a database'); return; }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.part', bytes);
    fs.renameSync(file + '.part', file);
    console.log(`[backup] restored ${bytes.length} bytes`);
  } catch (err) {
    console.warn('[backup] restore failed:', (err as Error).message);
  }
}

/** Uploads a copy if anything changed since the last upload. */
export async function backupOnce(): Promise<'off' | 'unchanged' | 'uploaded' | 'failed'> {
  const url = target();
  if (!url) return 'off';
  try {
    const d = db();
    const changes = (d.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
    if (changes === lastUploaded) return 'unchanged';
    const tmp = path.join(dataDir(), 'backup-upload.db');
    fs.rmSync(tmp, { force: true });
    d.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
    const body = fs.readFileSync(tmp);
    fs.rmSync(tmp, { force: true });
    const r = await fetch(url, { method: 'PUT', body: body.buffer.slice(body.byteOffset, body.byteOffset + body.byteLength) as ArrayBuffer });
    if (!r.ok) { console.warn(`[backup] upload failed: HTTP ${r.status}`); return 'failed'; }
    lastUploaded = changes;
    return 'uploaded';
  } catch (err) {
    console.warn('[backup] upload failed:', (err as Error).message);
    return 'failed';
  }
}

let timer: ReturnType<typeof setInterval> | null = null;
export function startBackups(everyMs = 20_000): void {
  if (!target() || timer) return;
  timer = setInterval(() => { void backupOnce(); }, everyMs);
  timer.unref?.();
}
