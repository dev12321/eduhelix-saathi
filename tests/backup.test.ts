import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { closeDb, db } from '@/lib/server/db';
import { backupOnce, restoreBackup } from '@/lib/server/backup';

const URL_ = 'http://saathi.r2/saathi.db';
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); closeDb(); });
const fresh = () => { const d = path.join(os.tmpdir(), `saathi-backup-${process.pid}-${Math.random()}`); vi.stubEnv('DATA_DIR', d); return d; };

describe('database backup to R2 (hosted on Cloudflare Containers)', () => {
  test('off unless SAATHI_BACKUP_URL is set', async () => {
    fresh();
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    expect(await backupOnce()).toBe('off');
    await restoreBackup();
    expect(f).not.toHaveBeenCalled();
  });

  test('uploads a copy after changes, and only when something changed', async () => {
    fresh();
    vi.stubEnv('SAATHI_BACKUP_URL', URL_);
    const puts: Uint8Array[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => { puts.push(new Uint8Array(init.body as ArrayBuffer)); return new Response('ok'); }));
    db().prepare("INSERT INTO sessions (id, name, lang, demo, data, updated_at) VALUES ('a', 'Riya', 'hi', 0, '{}', 'now')").run();
    expect(await backupOnce()).toBe('uploaded');
    expect(await backupOnce()).toBe('unchanged');
    expect(Buffer.from(puts[0].slice(0, 15)).toString()).toBe('SQLite format 3');
  });

  test('a new container restores the last copy before the database opens', async () => {
    const a = fresh();
    db().prepare("INSERT INTO sessions (id, name, lang, demo, data, updated_at) VALUES ('a', 'Riya', 'hi', 0, '{}', 'now')").run();
    db().exec(`VACUUM INTO '${path.join(a, 'copy.db')}'`);
    const bytes = fs.readFileSync(path.join(a, 'copy.db'));
    closeDb();
    fresh();
    vi.stubEnv('SAATHI_BACKUP_URL', URL_);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(bytes)));
    await restoreBackup();
    expect(db().prepare('SELECT name FROM sessions').all()).toEqual([{ name: 'Riya' }]);
  });

  test('no copy yet (first start) or R2 unreachable: starts empty, never fails', async () => {
    fresh();
    vi.stubEnv('SAATHI_BACKUP_URL', URL_);
    vi.stubGlobal('fetch', vi.fn(async () => new Response('not found', { status: 404 })));
    await restoreBackup();
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('down'); }));
    await restoreBackup();
    expect(db().prepare('SELECT COUNT(*) AS n FROM sessions').get()).toEqual({ n: 0 });
  });
});
