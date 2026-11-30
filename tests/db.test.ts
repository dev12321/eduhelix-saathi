import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saathi-db-'));
  vi.stubEnv('DATA_DIR', dir);
});
afterEach(async () => {
  const { closeDb } = await import('@/lib/server/db');
  closeDb();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const PHOTO_A = 'A green plant in soil under a bright sun: light rays travel from the sun to the leaves, water drops rise from the roots up the stem, CO2 bubbles drift from the air into the leaves and O2 bubbles float out of them, and the leaves glow as glucose is made. A sunlight slider changes how fast everything moves.';
const PHOTO_B = 'A plant growing in the ground under the sun; sunlight beams reach the leaves, water moves up from the roots through the stem, carbon dioxide bubbles enter the leaves and oxygen bubbles come out; a slider controls the sunlight.';
const DIGEST_A = "A cutaway of a child's body showing the digestive system: roti enters the mouth, teeth chew it, saliva softens it, it slides down the food pipe into the stomach which churns it with acid into a paste, then the small intestine absorbs nutrients into the blood; a speed slider.";
const DIGEST_B = 'The human digestive system as an animated body outline: food is chewed in the mouth, goes down the food pipe, is churned in the stomach with acid, nutrients pass from the small intestine into the blood, waste moves to the large intestine; play/pause and a speed slider.';
const HTML = '<svg viewBox="0 0 10 10"><circle r="3"/></svg><script>requestAnimationFrame(()=>{})</script>';

describe('progress is saved in the database', () => {
  test('sessions survive a restart (database closed and reopened)', async () => {
    const store = await import('@/lib/engine/store');
    const tutor = await import('@/lib/engine/tutor');
    const s = tutor.newSession({ id: 'kid-1', lang: 'hi' });
    await tutor.turn(s, { action: 'start' });
    await tutor.turn(s, { text: 'Riya', confidence: 1 });
    store.putSession(s);
    const { closeDb } = await import('@/lib/server/db');
    closeDb();
    expect(store.getSession('kid-1')?.name).toBe('Riya');
    expect(store.allSessions().map((x) => x.id)).toContain('kid-1');
    expect(fs.existsSync(path.join(dir, 'saathi.db'))).toBe(true);
  });
  test('an old sessions.json is imported once', async () => {
    fs.writeFileSync(path.join(dir, 'sessions.json'), JSON.stringify([{ id: 'old-1', name: 'Aman', lang: 'hi', lessons: [], unsure: [], stars: 2 }]));
    const store = await import('@/lib/engine/store');
    expect(store.getSession('old-1')?.name).toBe('Aman');
    expect(store.getSession('old-1')?.demo).toBe(false);
  });
});

describe('simulation library', () => {
  test('saves and finds the same simulation (same language, same idea)', async () => {
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    const hit = lib.findSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A });
    expect(hit?.html).toBe(HTML);
  });
  test('key words alone are strict: a reworded idea with the same title is found, a different title is not (that needs the search by meaning)', async () => {
    // Changed after the prompt audit: loose word overlap once showed a refraction drawing for reflection.
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    lib.saveSimulation({ lang: 'hi', title: 'Khana kaise pachta hai', idea: DIGEST_A, html: HTML + '<!--d-->', provider: 'anthropic' });
    expect(lib.findSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_B })?.title).toBe('Photosynthesis');
    expect(lib.findSimulation({ lang: 'hi', title: 'Digestive System', idea: DIGEST_B })).toBeNull();
  });
  test('never crosses languages or topics', async () => {
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    expect(lib.findSimulation({ lang: 'ta', title: 'Photosynthesis', idea: PHOTO_A })).toBeNull();
    expect(lib.findSimulation({ lang: 'hi', title: 'Digestive System', idea: DIGEST_B })).toBeNull();
    expect(lib.findSimulation({ lang: 'hi', title: 'Magnet', idea: 'A bar magnet pulls iron filings; a slider moves a nail closer.' })).toBeNull();
  });
  test('counts how often each simulation is reused, and lists the library without the HTML', async () => {
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    lib.findSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_B });
    lib.findSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A });
    const [row] = lib.listSimulations({ lang: 'hi' });
    expect(row.uses).toBe(2);
    expect(row).not.toHaveProperty('html');
    expect(row.bytes).toBe(HTML.length);
  });
});

describe('the drawing route uses the library', () => {
  test('a new process asking for a similar simulation gets it from the library, with no AI call', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const { POST } = await import('@/app/api/visual/route');
    const res = await POST(new Request('http://x/api/visual', { method: 'POST', headers: { 'content-type': 'application/json', 'x-saathi-key-anthropic': 'k' }, body: JSON.stringify({ idea: PHOTO_B, title: 'Photosynthesis', lang: 'hi' }) }));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ html: HTML, library: true });
    expect(f).not.toHaveBeenCalled();
  });
  test('a freshly drawn simulation is saved to the library', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: HTML }], stop_reason: 'end_turn' }), { status: 200 })));
    const { POST } = await import('@/app/api/visual/route');
    const idea = 'A battery, wires and a bulb; a switch closes the circuit and electrons flow, the bulb lights up ' + Math.random();
    await POST(new Request('http://x/api/visual', { method: 'POST', headers: { 'content-type': 'application/json', 'x-saathi-key-anthropic': 'k' }, body: JSON.stringify({ idea, title: 'Electric circuit', lang: 'hi' }) }));
    const lib = await import('@/lib/server/simulations');
    expect(lib.listSimulations({ lang: 'hi' }).map((r) => r.title)).toContain('Electric circuit');
  });
  test('without any AI key, a library simulation is still served (it is already drawn)', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) vi.stubEnv(k, '');
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    const { POST } = await import('@/app/api/visual/route');
    const res = await POST(new Request('http://x/api/visual', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idea: PHOTO_A, title: 'Photosynthesis', lang: 'hi' }) }));
    expect(res.status).toBe(200);
  });
});

describe('the library can be seen', () => {
  test('GET /api/simulations lists saved simulations (no HTML), filterable by language; /api/status counts them', async () => {
    const lib = await import('@/lib/server/simulations');
    lib.saveSimulation({ lang: 'hi', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    lib.saveSimulation({ lang: 'ta', title: 'Photosynthesis', idea: PHOTO_A, html: HTML, provider: 'anthropic' });
    const { GET } = await import('@/app/api/simulations/route');
    const all = await (await GET(new Request('http://x/api/simulations'))).json();
    expect(all.simulations).toHaveLength(2);
    expect(JSON.stringify(all)).not.toContain('<svg');
    const ta = await (await GET(new Request('http://x/api/simulations?lang=ta'))).json();
    expect(ta.simulations.map((s: { lang: string }) => s.lang)).toEqual(['ta']);
    const status = await import('@/app/api/status/route');
    const st = await (await status.GET(new Request('http://x/api/status'))).json();
    expect(st.library).toEqual({ simulations: 2 });
  });
});
