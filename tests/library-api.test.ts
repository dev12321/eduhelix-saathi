import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { db } from '@/lib/server/db';
import { setEmbedder } from '@/lib/server/embed';
import { saveSimulation } from '@/lib/server/simulations';
import { resetRateLimits } from '@/lib/server/rate-limit';

process.env.DATA_DIR = path.join(os.tmpdir(), `saathi-libapi-test-${process.pid}-${Date.now()}`);
const AXES = ['plant', 'sun', 'stomach', 'mirror'];
const fake = async (t: string) => { const v = AXES.map((w) => (t.toLowerCase().includes(w) ? 1 : 0)); const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };
const V1 = '<svg viewBox="0 0 10 10"><circle r="3"/></svg>';
const V2 = '<svg viewBox="0 0 10 10"><circle r="5"/></svg>';
const J = { 'content-type': 'application/json' };
const params = (id: number) => ({ params: Promise.resolve({ id: String(id) }) });

let id = 0;
beforeEach(async () => {
  db().exec('DELETE FROM simulation_versions; DELETE FROM simulations;');
  setEmbedder(fake);
  resetRateLimits();
  id = await saveSimulation({ lang: 'hi', title: 'Photosynthesis', description: 'A plant under the sun', tags: ['plant'], idea: 'plant sun', html: V1, provider: 'anthropic' });
  await saveSimulation({ lang: 'hi', title: 'Digestion', description: 'Food in the stomach', tags: ['stomach'], idea: 'stomach', html: V1, provider: 'anthropic' });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(() => setEmbedder(null));

const item = async () => import('@/app/api/simulations/[id]/route');

describe('simulation library API', () => {
  test('search ranks by meaning and never sends the HTML in the list', async () => {
    const { GET } = await import('@/app/api/simulations/route');
    const r = await (await GET(new Request('http://x/api/simulations?q=plant%20and%20sun'))).json();
    expect(r.simulations[0].title).toBe('Photosynthesis');
    expect(JSON.stringify(r)).not.toContain('<svg');
    expect(r.pinRequired).toBe(false);
  });

  test('one simulation comes with its HTML and its versions', async () => {
    const { GET } = await item();
    const r = await (await GET(new Request(`http://x/api/simulations/${id}`), params(id))).json();
    expect(r.simulation.html).toBe(V1);
    expect(r.versions.map((v: { version: number }) => v.version)).toEqual([1]);
  });

  test('an edit becomes a new version; unsafe HTML is refused and nothing changes', async () => {
    const { PATCH, GET } = await item();
    const bad = await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: J, body: JSON.stringify({ html: '<svg></svg><script>fetch("https://evil.example")</script>' }) }), params(id));
    expect(bad.status).toBe(400);
    const ok = await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: J, body: JSON.stringify({ html: V2, tags: ['plant', 'leaf'], note: 'bigger sun' }) }), params(id));
    expect(ok.status).toBe(200);
    const r = await (await GET(new Request(`http://x/api/simulations/${id}`), params(id))).json();
    expect(r.simulation).toMatchObject({ html: V2, version: 2, tags: ['plant', 'leaf'] });
    expect(r.versions[0]).toMatchObject({ version: 2, note: 'bigger sun' });
    const old = await (await GET(new Request(`http://x/api/simulations/${id}?version=1`), params(id))).json();
    expect(old.html).toBe(V1);
  });

  test('with TEACHER_PIN set, changes need the PIN', async () => {
    vi.stubEnv('TEACHER_PIN', '4321');
    const { PATCH } = await item();
    const no = await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: J, body: JSON.stringify({ title: 'X' }) }), params(id));
    expect(no.status).toBe(401);
    const wrong = await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: { ...J, 'x-saathi-teacher-pin': '1111' }, body: JSON.stringify({ title: 'X' }) }), params(id));
    expect(wrong.status).toBe(401);
    const yes = await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: { ...J, 'x-saathi-teacher-pin': '4321' }, body: JSON.stringify({ title: 'X' }) }), params(id));
    expect(yes.status).toBe(200);
    const { GET } = await import('@/app/api/simulations/route');
    expect((await (await GET(new Request('http://x/api/simulations'))).json()).pinRequired).toBe(true);
  });

  test('restoring an old version keeps the history', async () => {
    const { PATCH } = await item();
    await PATCH(new Request(`http://x/api/simulations/${id}`, { method: 'PATCH', headers: J, body: JSON.stringify({ html: V2 }) }), params(id));
    const { POST } = await import('@/app/api/simulations/[id]/revert/route');
    const r = await (await POST(new Request(`http://x/api/simulations/${id}/revert`, { method: 'POST', headers: J, body: JSON.stringify({ version: 1 }) }), params(id))).json();
    expect(r.simulation).toMatchObject({ html: V1, version: 3 });
  });

  test('"improve with AI" returns a draft and does not change the saved version', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      seen.push(String(init.body));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: V2 }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const { POST, GET } = await import('@/app/api/simulations/[id]/improve/route');
    const r = await POST(new Request(`http://x/api/simulations/${id}/improve`, { method: 'POST', headers: { ...J, 'x-saathi-key-anthropic': 'k' }, body: JSON.stringify({ instruction: 'make the sun bigger' }) }), params(id));
    let body = await r.json();
    while (body.status === 'pending') {
      await new Promise((ok) => setTimeout(ok, 10));
      body = await (await GET(new Request(`http://x/api/simulations/${id}/improve?job=${body.job}`), params(id))).json();
    }
    expect(body.html).toBe(V2);
    expect(seen[0]).toContain('make the sun bigger');
    expect(seen[0]).toContain('circle r=\\"3\\"'); // the current code was sent
    const { GET: one } = await item();
    expect((await (await one(new Request(`http://x/api/simulations/${id}`), params(id))).json()).simulation.version).toBe(1);
  });

  test('delete removes a simulation and its versions; it needs the PIN when one is set', async () => {
    vi.stubEnv('TEACHER_PIN', '4321');
    const { DELETE, GET } = await item();
    expect((await DELETE(new Request(`http://x/api/simulations/${id}`, { method: 'DELETE' }), params(id))).status).toBe(401);
    const ok = await DELETE(new Request(`http://x/api/simulations/${id}`, { method: 'DELETE', headers: { 'x-saathi-teacher-pin': '4321' } }), params(id));
    expect(ok.status).toBe(200);
    expect((await GET(new Request(`http://x/api/simulations/${id}`), params(id))).status).toBe(404);
    expect(db().prepare('SELECT COUNT(*) AS n FROM simulation_versions WHERE sim_id = ?').get(id)).toEqual({ n: 0 });
    expect((await DELETE(new Request(`http://x/api/simulations/${id}`, { method: 'DELETE', headers: { 'x-saathi-teacher-pin': '4321' } }), params(id))).status).toBe(404);
  });

  test('the options follow the AI provider in use, in plain words without model names', async () => {
    const { GET } = await import('@/app/api/simulations/options/route');
    const claude = await (await GET(new Request('http://x/api/simulations/options', { headers: { 'x-saathi-key-anthropic': 'k' } }))).json();
    expect(claude.provider).toBe('anthropic');
    expect(claude.choices.models.map((m: { label: string }) => m.label)).toEqual(['Quick and cheap', 'Balanced', 'Best quality']);
    expect(JSON.stringify(claude)).not.toMatch(/claude-|haiku|sonnet|opus/i);
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    const other = await (await GET(new Request('http://x/api/simulations/options', { headers: { 'x-saathi-key-openai': 'k', 'x-saathi-provider-llm': 'openai' } }))).json();
    expect(other.provider).toBe('openai');
    expect(other.choices).toBeNull();
  });

  test('the teacher\'s choice reaches the AI; no choice means Balanced, Think it through', async () => {
    const seen: Record<string, unknown>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      seen.push(JSON.parse(String(init.body)));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: V2 }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const { POST } = await import('@/app/api/simulations/[id]/improve/route');
    const send = (extra: object) => POST(new Request(`http://x/api/simulations/${id}/improve`, { method: 'POST', headers: { ...J, 'x-saathi-key-anthropic': 'k' }, body: JSON.stringify({ instruction: 'bigger sun', ...extra }) }), params(id));
    await send({ model: 'best', effort: 'high' });
    await send({});
    expect(seen.map((b) => [b.model, (b.output_config as { effort: string }).effort])).toEqual([['claude-opus-5-5', 'high'], ['claude-sonnet-5-5', 'medium']]);
  });
});
