import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setEmbedder } from '@/lib/server/embed';
import { saveSimulation } from '@/lib/server/simulations';
import { resetRateLimits } from '@/lib/server/rate-limit';

process.env.DATA_DIR = path.join(os.tmpdir(), `saathi-live-test-${process.pid}-${Date.now()}`);
const H = { 'content-type': 'application/json', 'x-saathi-key-anthropic': 'k-test' };
const SVG = '<svg viewBox="0 0 10 10"><circle r="3"/></svg>';
const AXES = ['plant', 'sun', 'food', 'stomach'];
const fake = async (t: string) => { const v = AXES.map((w) => (t.toLowerCase().includes(w) ? 1 : 0)); const n = Math.hypot(...v) || 1; return v.map((x) => x / n); };

const claude = (reply: object | string, seen: string[] = []) => vi.fn(async (_url: string, init: RequestInit) => {
  seen.push(String(init.body));
  const text = typeof reply === 'string' ? reply : JSON.stringify(reply);
  return new Response(JSON.stringify({ content: [{ type: 'text', text }], stop_reason: 'end_turn' }), { status: 200 });
});
const turn = async (body: object) => {
  const { POST } = await import('@/app/api/turn/route');
  return (await POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify({ lang: 'hi', ...body }) }))).json();
};

beforeEach(() => { vi.stubEnv('SAATHI_LIVE', 'on'); setEmbedder(fake); resetRateLimits(); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
afterAll(() => setEmbedder(null));

describe('live AI turns', () => {
  test('a follow-up question goes to the AI with the conversation, and its reply is spoken', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'Achha sawaal! Sunlight paudhe ka chulha hai.', topic: { title: 'Photosynthesis' } }, seen));
    const start = await turn({ action: 'start' });
    const a = await turn({ sessionId: start.sessionId, text: 'photosynthesis kya hai', confidence: 0.9 });
    expect(a.say).toBe('Achha sawaal! Sunlight paudhe ka chulha hai.');
    const b = await turn({ sessionId: start.sessionId, text: 'sunlight hi kyun chahiye?', confidence: 0.9 });
    expect(b.say).toContain('Sunlight');
    const last = JSON.parse(seen.at(-1) as string).messages[0].content as string;
    expect(last).toContain('photosynthesis kya hai'); // the earlier turn is in the conversation
    expect(last).toContain('sunlight hi kyun chahiye?');
  });

  test('a tapped live card is the child saying its label', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'Theek hai!' }, seen));
    const start = await turn({ action: 'start' });
    await turn({ sessionId: start.sessionId, card: 'say:Ek example do' });
    expect(JSON.parse(seen.at(-1) as string).messages[0].content).toContain('TAPPED: "Ek example do"');
  });

  test('the AI is offered matching library simulations and its pick is shown by id', async () => {
    const id = await saveSimulation({ lang: 'hi', title: 'Photosynthesis', description: 'A plant under the sun makes food', tags: ['plant', 'sun'], idea: 'plant sun food scene', html: SVG, provider: 'anthropic' });
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      seen.push(String(init.body));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ say: 'Dekho!', sim: { use: id, caption: 'Slider hilao' } }) }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const start = await turn({ action: 'start' });
    const r = await turn({ sessionId: start.sessionId, text: 'plant food kaise banata hai sun se', confidence: 0.9 });
    expect(JSON.parse(seen.at(-1) as string).messages[0].content).toContain(`#${id} Photosynthesis`);
    expect(r.show.visual).toMatchObject({ kind: 'custom', simId: id, caption: 'Slider hilao' });
    const { POST } = await import('@/app/api/visual/route');
    const v = await (await POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea: 'zzz unrelated', simId: id, lang: 'hi' }) }))).json();
    expect(v.html).toBe(SVG);
    expect(v.library).toBe(true);
  });

  test('a "new" simulation that is already in the library is not drawn again', async () => {
    const id = await saveSimulation({ lang: 'hi', title: 'Digestion', description: 'Food goes to the stomach', tags: ['stomach'], idea: 'digestion body scene', html: SVG, provider: 'anthropic' });
    const fetch = claude({ say: 'Banata hoon', sim: { new: { title: 'How food is digested', description: 'food in the stomach', tags: ['stomach', 'food'], idea: 'A body outline with stomach' } } });
    vi.stubGlobal('fetch', fetch);
    const start = await turn({ action: 'start' });
    const r = await turn({ sessionId: start.sessionId, text: 'khana kaise pachta hai', confidence: 0.9 });
    expect(r.show.visual).toMatchObject({ simId: id });
    expect(fetch).toHaveBeenCalledTimes(1); // the turn only, no drawing call
  });

  test('when the AI fails, the offline tutor answers instead', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"overloaded"}', { status: 529 })));
    const start = await turn({ action: 'start' });
    const r = await turn({ sessionId: start.sessionId, text: 'mera naam Riya hai', confidence: 0.9 });
    expect(r.say).toContain('Riya'); // the offline tutor took the name
  });
});
