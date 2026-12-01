import { describe, expect, it } from 'vitest';
import { newSession } from '@/lib/engine/tutor';
import { applyLiveReply, livePrompt, LIVE_HISTORY } from '@/lib/engine/live';
import type { Hit } from '@/lib/server/simulations';

const hit = (id: number, lang = 'hi'): Hit => ({
  id, lang, title: 'Photosynthesis', description: 'A plant makes food in sunlight', tags: ['plant'], idea: 'plant sun', provider: null,
  bytes: 10, uses: 3, version: 2, createdAt: '', updatedAt: null, lastUsedAt: null, score: 0.7,
});
const reply = (x: object) => JSON.stringify(x);
const session = () => { const s = newSession({ id: 't', lang: 'hi' }); s.state = 'ask'; return s; };

describe('live prompt', () => {
  it('carries the conversation, the child and the library matches', () => {
    const s = session();
    s.name = 'Riya';
    s.chat = [{ who: 'saathi', text: 'Photosynthesis mein paudhe khana banate hain. Kis cheez ki roshni chahiye?' }];
    const p = livePrompt(s, { text: 'sunlight hi kyun chahiye?', confidence: 0.8 }, [hit(12)]);
    expect(p.system).toMatch(/Hinglish/);
    expect(p.user).toContain('Riya');
    expect(p.user).toContain('Kis cheez ki roshni chahiye?');
    expect(p.user).toContain('sunlight hi kyun chahiye?');
    expect(p.user).toContain('#12');
    expect(p.user).toMatch(/80%/);
  });
});

describe('applying a live reply', () => {
  it('answers in the reply shape the screen already uses', () => {
    const s = session();
    const { out } = applyLiveReply(s, reply({ say: 'Achha sawaal! Sunlight se energy milti hai.', mood: 'warm', topic: { title: 'Photosynthesis', emoji: '🌱', subject: 'Science' }, cards: [{ label: 'Haan, samjha', emoji: '👍' }] }), { text: 'sunlight hi kyun chahiye?' }, []);
    expect(out.say).toBe('Achha sawaal! Sunlight se energy milti hai.');
    expect(out.listen).toBe(true);
    expect(out.show.title).toBe('Photosynthesis');
    expect(out.show.cards[0]).toEqual({ label: 'Haan, samjha', emoji: '👍', value: 'say:Haan, samjha' });
    expect(s.chat?.map((m) => m.who)).toEqual(['child', 'saathi']);
  });

  it('the tutor decides the buttons: shown when it sends them, none when it sends none', () => {
    const s = session();
    expect(applyLiveReply(s, reply({ say: 'Batao, kya lagta hai?', cards: [] }), { text: 'x' }, []).out.show.cards).toEqual([]);
    expect(applyLiveReply(s, reply({ say: 'Chalo, chuno:', cards: [{ label: 'Sunlight', emoji: '☀️' }] }), { text: 'pata nahi' }, []).out.show.cards)
      .toEqual([{ label: 'Sunlight', emoji: '☀️', value: 'say:Sunlight' }]);
  });

  it('the tutor is told the misses in a row, and the rule for when buttons help', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'Phir socho.', check: { question: 'Roshni?', correct: false } }), { text: 'paani' }, []);
    applyLiveReply(s, reply({ say: 'Kya kaha?', confused: true }), { text: 'hmm' }, []);
    const p = livePrompt(s, { text: 'pata nahi' }, []);
    expect(p.user).toMatch(/MISSES IN A ROW.*: 2/);
    expect(p.system).toMatch(/usually send \[\]/);
    applyLiveReply(s, reply({ say: 'Sahi!', check: { question: 'Roshni?', correct: true } }), { text: 'sunlight' }, []);
    expect(livePrompt(s, { text: 'x' }, []).user).toMatch(/MISSES IN A ROW.*: 0/);
  });

  it('no fixed lesson plan: the tutor ends a topic when the child has understood it', () => {
    const p = livePrompt(session(), { text: 'x' }, []).system;
    expect(p).not.toMatch(/2 to 4/);
    expect(p).toMatch(/no fixed lesson plan/);
    expect(p).toMatch(/until the child shows they really understand/);
  });

  it('tells the tutor that "I don\'t know" is a miss (so a stuck child gets buttons)', () => {
    expect(livePrompt(session(), { text: 'pata nahi' }, []).system).toMatch(/"I don't know".*"correct": false/);
  });

  it('unclear speech counts as a miss', () => {
    const s = session();
    const cards = [{ label: 'Haan' }];
    applyLiveReply(s, reply({ say: 'Phir se?', cards }), { text: 'mm', confidence: 0.3 }, []);
    expect(applyLiveReply(s, reply({ say: 'Ek baar aur?', cards }), { text: 'hm', confidence: 0.2 }, []).out.show.cards).toHaveLength(1);
  });

  it('learns the name', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'Hi Riya!', name: 'Riya' }), { text: 'mera naam Riya hai' }, []);
    expect(s.name).toBe('Riya');
  });

  it('counts checks and gives a star when the topic is done', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'Sahi!', topic: { title: 'Photosynthesis' }, check: { question: 'Roshni?', correct: true } }), { text: 'sunlight' }, []);
    applyLiveReply(s, reply({ say: 'Koi baat nahi.', check: { question: 'Raat?', correct: false } }), { text: 'haan' }, []);
    const { out } = applyLiveReply(s, reply({ say: 'Shabaash!', check: { question: 'Rang?', correct: true }, topicDone: true }), { text: 'chlorophyll' }, []);
    expect(out.event).toBe('recap');
    expect(s.stars).toBe(1);
    expect(s.lessons[0]).toMatchObject({ title: 'Photosynthesis', correct: 2, total: 3, missed: ['Raat?'], source: 'ai' });
    expect(s.live).toBeNull();
  });

  it('keeps progress when the child moves to another topic midway', () => {
    const s = session();
    applyLiveReply(s, reply({ say: 'Sahi!', topic: { title: 'Photosynthesis' }, check: { question: 'Roshni?', correct: true } }), { text: 'sunlight' }, []);
    applyLiveReply(s, reply({ say: 'Chalo digestion!', topic: { title: 'Digestion' } }), { text: 'khana kaise pachta hai' }, []);
    expect(s.lessons[0]).toMatchObject({ title: 'Photosynthesis', correct: 1, total: 1 });
    expect(s.live?.title).toBe('Digestion');
  });

  it('shows a library simulation it was offered, and keeps it on screen', () => {
    const s = session();
    const a = applyLiveReply(s, reply({ say: 'Dekho!', sim: { use: 12, caption: 'Slider hilao' } }), { text: 'photosynthesis' }, [hit(12)]);
    expect(a.out.show.visual).toMatchObject({ kind: 'custom', simId: 12, caption: 'Slider hilao' });
    expect(a.sim).toBeNull();
    const b = applyLiveReply(s, reply({ say: 'Aur kuch?' }), { text: 'achha' }, []);
    expect(b.out.show.visual).toMatchObject({ simId: 12 });
    const c = applyLiveReply(s, reply({ say: 'Theek hai', sim: { hide: true } }), { text: 'band karo' }, []);
    expect(c.out.show.visual).toBeNull();
  });

  it('ignores a library id it was not offered', () => {
    const s = session();
    const { out } = applyLiveReply(s, reply({ say: 'Dekho!', sim: { use: 99 } }), { text: 'x' }, [hit(12)]);
    expect(out.show.visual).toBeNull();
  });

  it('asks for a new simulation with its title, description and tags', () => {
    const s = session();
    const { out, sim } = applyLiveReply(s, reply({ say: 'Ek simulation banata hoon.', sim: { new: { title: 'Digestion', description: 'Food moves from mouth to stomach', tags: ['body', 'Food'], idea: 'A child body outline...', caption: 'Khana chalao' } } }), { text: 'digestion' }, []);
    expect(sim).toEqual({ title: 'Digestion', description: 'Food moves from mouth to stomach', tags: ['body', 'food'], idea: 'A child body outline...' });
    expect(out.show.visual).toMatchObject({ kind: 'custom', idea: 'A child body outline...', caption: 'Khana chalao' });
  });

  it('shows a built-in maths picture', () => {
    const s = session();
    const { out } = applyLiveReply(s, reply({ say: 'Roti ke 4 tukde', visual: { kind: 'fraction', parts: 4, shaded: 1, shape: 'roti' } }), { text: 'fraction' }, []);
    expect(out.show.visual).toMatchObject({ kind: 'fraction', parts: 4 });
  });

  it('a broken reply still answers and does not lose the conversation', () => {
    const s = session();
    s.chat = [{ who: 'saathi', text: 'Pehle wali baat' }];
    const { out } = applyLiveReply(s, 'not json at all', { text: 'kya?' }, []);
    expect(out.say.length).toBeGreaterThan(0);
    expect(out.listen).toBe(true);
    expect(s.chat?.[0].text).toBe('Pehle wali baat');
  });

  it('keeps only the recent conversation', () => {
    const s = session();
    for (let i = 0; i < LIVE_HISTORY + 10; i++) applyLiveReply(s, reply({ say: 'ok ' + i }), { text: 'q ' + i }, []);
    expect(s.chat?.length).toBe(LIVE_HISTORY);
    expect(s.chat?.at(-1)?.text).toBe('ok ' + (LIVE_HISTORY + 9));
  });

  it('English: no Hinglish examples to copy, and cards and titles must match the language', () => {
    const s = session(); s.lang = 'en';
    const p = livePrompt(s, { text: 'what is friction' }, []);
    expect(p.system).not.toMatch(/ek example do|Kuch aur/);
    expect(p.system).toMatch(/cards, the topic title and captions in the same language as "say"/);
    const hi = livePrompt(session(), { text: 'friction kya hai' }, []);
    expect(hi.system).toMatch(/ek example do/); // Hinglish keeps its own example
  });

  it('English: the topic title is the plain English name, never "Gharshan (Friction)"', () => {
    const s = session(); s.lang = 'en';
    const a = applyLiveReply(s, JSON.stringify({ say: 'Friction slows things.', topic: { title: 'Gharshan (Friction)', titleEn: 'Friction' } }), { text: 'what is friction' }, []);
    expect(a.out.show.title).toBe('Friction');
    const t = session(); t.lang = 'en';
    const b = applyLiveReply(t, JSON.stringify({ say: 'ok', topic: { title: 'Gharshan (Friction)' } }), { text: 'x' }, []);
    expect(b.out.show.title).toBe('Friction');
  });

  it('the greeting instruction names the language (Claude greeted an English child in Hinglish)', () => {
    const s = session(); s.lang = 'en';
    expect(livePrompt(s, { text: '', opening: true }, []).user).toMatch(/only in English/);
    const t = session(); t.lang = 'ta';
    expect(livePrompt(t, { text: '', opening: true }, [], { viaEnglish: true }).user).toMatch(/only in English/); // translated afterwards
    expect(livePrompt(session(), { text: '', opening: true }, []).user).toMatch(/only in Hinglish/);
  });
});

describe('learner redesign: tutor side', () => {
  it('a learned topic carries what the child can now explain', () => {
    const s = session(); s.lang = 'en';
    applyLiveReply(s, JSON.stringify({ say: 'Yes!', topic: { title: 'Evaporation' }, check: { question: 'Why?', correct: true } }), { text: 'heat' }, []);
    const { out } = applyLiveReply(s, JSON.stringify({ say: 'You got it!', check: { question: 'Faster?', correct: true }, topicDone: true, learned: ['Heat turns water to vapour', 'Wind dries clothes faster', 'x'.repeat(200), 'fourth'] }), { text: 'wind' }, []);
    expect(out.event).toBe('recap');
    expect(out.show.learned).toHaveLength(3);
    expect(out.show.learned?.[2].length).toBeLessThanOrEqual(80);
    expect(s.lessons[0].learned?.[0]).toBe('Heat turns water to vapour');
  });

  it('the progress trail: right answers on the current topic', () => {
    const s = session();
    const { out } = applyLiveReply(s, JSON.stringify({ say: 'Sahi!', topic: { title: 'Fraction' }, check: { question: 'Aadha?', correct: true } }), { text: 'aadha' }, []);
    expect(out.show.score).toEqual({ correct: 1, total: 1 });
  });

  it('replies are kept short, with the question as its own sentence', () => {
    expect(livePrompt(session(), { text: 'x' }, []).system).toMatch(/At most 2 short sentences/);
  });

  it('a language switch asks the last question again, and is not counted as an answer', () => {
    const s = session(); s.lang = 'ta';
    s.chat = [{ who: 'saathi', text: 'Raat ko paudha khana banayega?' }];
    const p = livePrompt(s, { text: '', relang: true }, [], { viaEnglish: true });
    expect(p.user).toMatch(/SWITCHED THE LANGUAGE TO Tamil/);
    applyLiveReply(s, JSON.stringify({ say: 'At night, will the plant make food?' }), { text: '', relang: true }, []);
    expect(s.chat?.map((m) => m.who)).toEqual(['saathi', 'saathi']); // no empty child line
  });
});
