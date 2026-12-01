import { getLocale } from '@/lib/locales';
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

  test('switching language mid-lesson: the tutor asks its last question again in the new language', async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'Raat ko paudha khana banayega?' }, seen));
    const start = await turn({ action: 'start' });
    await turn({ sessionId: start.sessionId, text: 'paudhe khana kaise banate hain', confidence: 0.9 });
    const r = await turn({ sessionId: start.sessionId, action: 'switch-lang', lang: 'en' });
    expect(r.lang).toBe('en');
    expect(JSON.parse(seen.at(-1) as string).messages[0].content).toMatch(/SWITCHED THE LANGUAGE TO English/);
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
    const before = fetch.mock.calls.length; // the AI's greeting
    const r = await turn({ sessionId: start.sessionId, text: 'khana kaise pachta hai', confidence: 0.9 });
    expect(r.show.visual).toMatchObject({ simId: id });
    expect(fetch.mock.calls.length - before).toBe(1); // the turn only, no drawing call
  });

  test('when the AI fails, it tries once more, then asks the child to try again (no scripted lesson takes over)', async () => {
    const f = vi.fn(async () => new Response('{"error":"overloaded"}', { status: 529 }));
    vi.stubGlobal('fetch', f);
    const start = await turn({ action: 'start' });
    const before = f.mock.calls.length;
    const r = await turn({ sessionId: start.sessionId, text: 'fraction kya hai', confidence: 0.9 });
    expect(f.mock.calls.length - before).toBe(2); // one retry
    expect(r.say).toBe(getLocale('hi').msg.network);
    expect(r.show.cards).toEqual([]);
    expect(r.show.progress).toBeNull(); // no offline lesson plan started
  });

  test('Tamil: Claude writes English, Sarvam translates; the child gets Tamil and Claude keeps its English', async () => {
    const claudeBodies: string[] = [];
    const sarvamBodies: Record<string, string>[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (String(url).includes('sarvam.ai')) {
        const b = JSON.parse(String(init.body)) as Record<string, string>;
        sarvamBodies.push(b);
        return new Response(JSON.stringify({ translated_text: b.input.split('\n').map((l) => `TA(${l})`).join('\n') }), { status: 200 });
      }
      claudeBodies.push(String(init.body));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: JSON.stringify({ say: 'Plants make food from sunlight.', topic: { title: 'Photosynthesis', native: 'ஒளிச்சேர்க்கை' }, cards: [{ label: 'Give an example' }] }) }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const tamil = { ...H, 'x-saathi-key-sarvam': 'sk' };
    const { POST } = await import('@/app/api/turn/route');
    const send = async (b: object) => (await POST(new Request('http://x/api/turn', { method: 'POST', headers: tamil, body: JSON.stringify({ lang: 'ta', ...b }) }))).json();
    const start = await send({ action: 'start' });
    const r = await send({ sessionId: start.sessionId, text: 'ஒளிச்சேர்க்கை என்றால் என்ன?', confidence: 0.9 });
    expect(r.say).toBe('TA(Plants make food from sunlight.)');
    expect(r.show.title).toBe('ஒளிச்சேர்க்கை'); // the school-book term, not a translation of one word
    expect(r.show.subtitle).toBe('Photosynthesis');
    expect(r.show.cards[0].label).toBe('TA(Give an example)'); // Claude's own buttons, translated
    expect(sarvamBodies.some((b) => b.target_language_code === 'ta-IN')).toBe(true);
    expect(JSON.parse(claudeBodies[0]).system).toMatch(/translated into Tamil/);
    await send({ sessionId: start.sessionId, text: 'ஏன்?', confidence: 0.9 });
    const second = JSON.parse(claudeBodies[1]).messages[0].content as string;
    expect(second).toContain('Saathi: Plants make food from sunlight.'); // its own English, not the translation
  });

  test('Tamil without a Sarvam key: Claude writes Tamil itself (as before)', async () => {
    vi.stubEnv('SARVAM_API_KEY', '');
    const bodies: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'வணக்கம்' }, bodies));
    const { POST } = await import('@/app/api/turn/route');
    const send = async (b: object) => (await POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify({ lang: 'ta', ...b }) }))).json();
    const start = await send({ action: 'start' });
    const r = await send({ sessionId: start.sessionId, text: 'வணக்கம்', confidence: 0.9 });
    expect(r.say).toBe('வணக்கம்');
    expect(JSON.parse(bodies[0]).system).not.toMatch(/translated into/);
  });

  test('with an AI tutor, the greeting is written by the AI in the chosen language (not a stored line)', async () => {
    const bodies: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'Hello! I am Saathi. What is your name?' }, bodies));
    const { POST } = await import('@/app/api/turn/route');
    const r = await (await POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify({ lang: 'en', action: 'start' }) }))).json();
    expect(r.say).toBe('Hello! I am Saathi. What is your name?');
    expect(JSON.parse(bodies[0]).messages[0].content).toMatch(/JUST OPENED SAATHI/);
  });

  test('if the AI cannot greet, the stored greeting is used and remembered for the next AI turn', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 529 })));
    const { POST } = await import('@/app/api/turn/route');
    const r = await (await POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify({ lang: 'en', action: 'start' }) }))).json();
    expect(r.say).toMatch(/^Hello! I am Saathi/);
    const bodies: string[] = [];
    vi.stubGlobal('fetch', claude({ say: 'Nice to meet you, Kiran!' }, bodies));
    await POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify({ lang: 'en', sessionId: r.sessionId, text: 'Kiran', confidence: 0.9 }) }));
    expect(JSON.parse(bodies[0]).messages[0].content).toMatch(/Saathi: Hello! I am Saathi/);
  });
});
