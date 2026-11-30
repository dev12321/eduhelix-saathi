import { afterEach, describe, expect, it, vi } from 'vitest';
import { newSession, setLanguage } from '@/lib/engine/tutor';
import { applyLiveReply, livePrompt } from '@/lib/engine/live';
import { systemPrompt, visualSystemPrompt } from '@/lib/plugins/llm/prompt';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { translateLiveReply } from '@/lib/server/translate';
import { isMatch, keyWords } from '@/lib/server/simulations';

afterEach(() => { vi.unstubAllGlobals(); });
const session = (lang: 'hi' | 'en' | 'ta' = 'hi') => { const s = newSession({ id: 't', lang }); s.state = 'ask'; return s; };
const reply = (x: object) => JSON.stringify(x);

describe('safety: a child in distress', () => {
  it('the live and lesson prompts tell the tutor to respond kindly and point to Childline 1098', () => {
    expect(livePrompt(session(), { text: 'x' }, []).system).toMatch(/1098/);
    expect(systemPrompt('hi')).toMatch(/1098/);
  });
  it('a distress flag is saved for the teacher', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'I am sorry. Please talk to a trusted adult, or call 1098.', distress: true }), { text: 'mujhe dar lagta hai' }, []);
    expect(s.unsure.at(-1)?.doubt).toBe('mujhe dar lagta hai');
  });
});

describe('switching language mid-conversation', () => {
  it('clears the old simulation, re-titles the topic in English, and tells the tutor', () => {
    const s = session('hi');
    applyLiveReply(s, reply({ say: 'Chalo', topic: { title: 'Prakash sanshleshan', titleEn: 'Photosynthesis' }, sim: { new: { title: 'P', description: 'd', tags: [], idea: 'plant' } } }), { text: 'x' }, []);
    setLanguage(s, 'en');
    expect(s.visualNow).toBeNull();
    expect(s.live?.title).toBe('Photosynthesis');
    expect(s.chat?.at(-1)?.text).toMatch(/switched the language to English/);
  });
});

describe('model output checks', () => {
  it('captions follow the language of say (no double translation)', () => {
    const p = livePrompt(session('ta'), { text: 'x' }, [], { viaEnglish: true });
    expect(p.system).not.toMatch(/in the child's language/);
  });
  it('a "native" title in the wrong script is not used', async () => {
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body)) as { input: string };
      return new Response(JSON.stringify({ translated_text: b.input.split('\n').map((l) => `TE(${l})`).join('\n') }), { status: 200 });
    }));
    const out = await translateLiveReply(reply({ say: 'Hi', topic: { title: 'Friction', native: 'உராய்வு' } }), { key: 'k', target: 'te-IN', lang: 'te' });
    expect(JSON.parse(out!.text).topic.title).toBe('TE(Friction)'); // Tamil script refused for Telugu
  });
  it("the child's name is protected from translation", async () => {
    const seen: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (_u: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body)) as { input: string };
      seen.push(b.input);
      return new Response(JSON.stringify({ translated_text: b.input }), { status: 200 });
    }));
    const out = await translateLiveReply(reply({ say: 'Well done, Kiran!' }), { key: 'k', target: 'ta-IN', lang: 'ta' }, 'Kiran');
    expect(seen[0]).not.toMatch(/Kiran/);
    expect(JSON.parse(out!.text).say).toContain('Kiran');
  });
  it('a cut-off live reply counts as no reply (the fallback answers), not as the child being misunderstood', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ content: [{ type: 'text', text: '{"say":"half' }], stop_reason: 'max_tokens' }), { status: 200 })));
    expect(await anthropic.complete('s', 'u', { key: 'k' }, { task: 'live' })).toBeNull();
  });
  it('a simulation id sent as a string is accepted', () => {
    const s = session();
    const hit = { id: 12, lang: 'hi', title: 'P', description: 'd', tags: [], score: 0.7 };
    const { out } = applyLiveReply(s, reply({ say: 'Dekho', sim: { use: '12' } }), { text: 'x' }, [hit]);
    expect(out.show.visual).toMatchObject({ simId: 12 });
  });
  it('no star for a topic with no answers', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'Done', topic: { title: 'Friction' }, topicDone: true }), { text: 'x' }, []);
    expect(s.stars).toBe(0);
  });
  it('the same topic reworded is not a new topic', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'a', topic: { title: 'Friction', titleEn: 'Friction' }, check: { question: 'q', correct: true } }), { text: 'x' }, []);
    applyLiveReply(s, reply({ say: 'b', topic: { title: 'Gharshan', titleEn: 'friction' } }), { text: 'y' }, []);
    expect(s.lessons).toHaveLength(0);
    expect(s.live?.total).toBe(1);
  });
});

describe('simulation labels and reuse', () => {
  it('only Hinglish drawings get the Hinglish label example', () => {
    expect(visualSystemPrompt('hi')).toMatch(/Aane wali kiran/);
    expect(visualSystemPrompt('hi-deva')).not.toMatch(/Aane wali kiran|Darpan \(mirror\)/);
    expect(visualSystemPrompt('ta')).not.toMatch(/Aane wali kiran/);
  });
  it('a reflection drawing is not reused for refraction by shared words alone', () => {
    const want = { title: 'Reflection', words: keyWords('torch beam bouncing off a mirror, angle slider') };
    const have = { title: 'Refraction', words: keyWords('torch beam bending through a glass slab, angle slider') };
    expect(isMatch(want, have)).toBe(false);
  });
});
