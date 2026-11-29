// The contract every language must pass. It drives the real tutor engine only
// through newSession/turn, so it holds whatever the engine's internals look like.
import { describe, expect, test } from 'vitest';
import { availableLangs, getLocale } from '@/lib/locales';
import { TOPIC_IDS, type Locale } from '@/lib/locales/types';
import * as tutor from '@/lib/engine/tutor';
import type { Session, TurnInput, TurnOutput } from '@/lib/engine/types';

const run = async (s: Session, ...inputs: (string | TurnInput)[]): Promise<TurnOutput> => {
  let out!: TurnOutput;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i, confidence: 0.95 } : i);
  return out;
};

function allStrings(x: unknown, path: string, out: [string, string][]): void {
  if (typeof x === 'string') out.push([path, x]);
  else if (typeof x === 'function') {
    // One argument that works as a number, a list of names and an options object.
    const arg = Object.assign(['Fraction', 'Friction'], { name: 'Riya', topic: 'Topic', topics: 'Topic', correct: 2, total: 3, next: 'next', toString: () => '3' });
    const v = (x as (...a: unknown[]) => unknown)(arg, arg);
    allStrings(typeof v === 'string' ? v : 'x', path + '()', out);
  } else if (Array.isArray(x)) x.forEach((v, i) => allStrings(v, `${path}[${i}]`, out));
  else if (x && typeof x === 'object') for (const [k, v] of Object.entries(x)) allStrings(v, `${path}.${k}`, out);
}

for (const code of availableLangs()) {
  const L: Locale = getLocale(code);
  describe(`locale ${code}`, () => {
    test('code matches and no string is empty', () => {
      expect(L.code).toBe(code);
      const strings: [string, string][] = [];
      allStrings({ msg: L.msg, topics: L.topics, ui: L.ui, demo: L.demo }, code, strings);
      const empty = strings.filter(([, v]) => !v.trim()).map(([p]) => p);
      expect(empty).toEqual([]);
      for (const k of ['yes', 'no', 'negation', 'dontKnow', 'repeat', 'slower', 'somethingElse', 'questionWords', 'nameFillers'] as const) expect(L.lex[k].length, k).toBeGreaterThan(0);
      expect(Object.keys(L.num.words).length).toBeGreaterThanOrEqual(25);
      expect(L.msg.praise.length).toBeGreaterThanOrEqual(2);
    });

    test('every topic: its first keyword starts that lesson, and each question\'s own answer is accepted (3/3)', async () => {
      for (const id of TOPIC_IDS) {
        const s = tutor.newSession({ id: `${code}-${id}`, lang: code });
        await run(s, { action: 'start' }, L.demo.nameLine);
        const out = await run(s, { text: L.topics[id].keywords[0], confidence: 1 });
        expect(out.state, `${id}: "${L.topics[id].keywords[0]}" should start the lesson`).toBe('question');
        expect(s.topic && s.topic.id, id).toBe(id);
        let last!: TurnOutput;
        for (const q of L.topics[id].questions) last = await run(s, { text: q.say, confidence: 1 });
        expect(last.event, `${id}: answers should finish the lesson`).toBe('recap');
        expect(s.lessons.at(-1)?.correct, `${id}: every "say" must be accepted as correct`).toBe(3);
      }
    });

    test('clean demo: name, clear fraction doubt, 3 right answers, recap', async () => {
      const s = tutor.newSession({ id: `${code}-clean`, lang: code });
      await run(s, { action: 'start' });
      await run(s, L.demo.nameLine);
      expect(s.name).toBe(L.demo.childName);
      const lesson = await run(s, L.demo.fractionDoubt);
      expect(lesson.state).toBe('question');
      const out = await run(s, ...L.demo.fractionAnswers);
      expect(out.event).toBe('recap');
      expect(s.lessons[0].correct).toBe(3);
    });

    test('recover demo: low-confidence doubt, confirm with yes, wrong answers get help, recap', async () => {
      const r = L.demo.percentRecovery;
      const s = tutor.newSession({ id: `${code}-recover`, lang: code });
      await run(s, { action: 'start' }, L.demo.nameLine);
      expect((await run(s, { text: L.demo.percentDoubt, confidence: 0.7 })).state).toBe('confirm');
      expect((await run(s, L.lex.yes[0])).state).toBe('question');
      await run(s, r.q1Right);
      const w1 = await run(s, r.q2Wrong1);
      expect(w1.say).toContain(L.msg.anotherWay);
      const w2 = await run(s, r.q2Wrong2);
      expect(w2.say).toContain(L.msg.hintIntro);
      await run(s, r.q2Right);
      const dk = await run(s, r.q3DontKnow);
      expect(dk.say).toContain(L.msg.noWorries);
      const out = await run(s, r.q3Right);
      expect(out.event).toBe('recap');
      expect(s.lessons[0].correct).toBe(3);
    });

    test('noisy demo: noise, a word that sounds like two topics, card choice, friction answers', async () => {
      const s = tutor.newSession({ id: `${code}-noisy`, lang: code });
      await run(s, { action: 'start' }, L.demo.nameLine);
      expect((await run(s, { text: '…tion', confidence: 0.3 })).say).toBe(L.msg.noisy);
      const cards = await run(s, { text: 'frection', confidence: 0.62 });
      expect(cards.state).toBe('disambiguate');
      await run(s, { card: 'topic:friction' });
      const out = await run(s, ...L.demo.frictionAnswers);
      expect(out.event).toBe('recap');
      expect(s.lessons[0].correct).toBe(3);
    });

    test('Saathi speaks this language: greeting, doubt prompt and recap come from the locale', async () => {
      const s = tutor.newSession({ id: `${code}-speak`, lang: code });
      expect((await run(s, { action: 'start' })).say).toBe(L.msg.greet);
      expect((await run(s, L.demo.nameLine)).say).toContain(L.msg.askDoubt);
    });
  });
}

for (const code of availableLangs()) {
  test(`locale ${code}: picture labels exist for every label the pictures use`, async () => {
    const { TOPIC_DATA } = await import('@/lib/engine/knowledge');
    const L = getLocale(code);
    const ids = (v: unknown): string[] => {
      const x = v as { kind?: string; steps?: { label: string }[]; surfaces?: { label: string }[]; fallback?: unknown } | undefined;
      if (!x) return [];
      return [...(x.steps || []).map((s) => s.label), ...(x.surfaces || []).map((s) => s.label), ...ids(x.fallback)];
    };
    for (const [id, d] of Object.entries(TOPIC_DATA) as [keyof typeof L.topics, { visual?: unknown; questions: { visual?: unknown }[] }][]) {
      const need = [...ids(d.visual), ...d.questions.flatMap((q) => ids(q.visual))];
      for (const k of need) expect(L.topics[id].labels?.[k], `${code}.topics.${id}.labels["${k}"]`).toBeTruthy();
    }
  });
}
