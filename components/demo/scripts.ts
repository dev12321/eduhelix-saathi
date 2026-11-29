// Scripted demo conversations, built from the selected language's locale
// (`demo` lines). They run through the real engine: each child line is injected
// as if the recogniser heard it, with the given confidence. The steps mirror the
// locale contract test (tests/locales.test.ts), so every locale's demos work.
import type { TurnInput } from '@/lib/engine/types';
import type { Locale } from '@/lib/locales/types';

export type DemoStep = TurnInput & { label?: string; noise?: boolean };
export interface Demo { id: 'clean' | 'noisy' | 'recover'; title: string; blurb: string; steps: DemoStep[] }

export function buildDemos(L: Locale): Demo[] {
  const d = L.demo;
  const r = d.percentRecovery;
  const say = (text: string): DemoStep => ({ text });
  return [
    {
      id: 'clean',
      title: d.titles.clean,
      blurb: d.titles.cleanBlurb,
      steps: [
        { action: 'start' },
        say(d.nameLine),
        say(d.fractionDoubt), // clear: Saathi starts the lesson straight away
        ...d.fractionAnswers.map(say),
      ],
    },
    {
      id: 'noisy',
      title: d.titles.noisy,
      blurb: d.titles.noisyBlurb,
      steps: [
        { action: 'start' },
        say(d.nameLine),
        { text: '…tion', confidence: 0.3, noise: true }, // drowned by noise
        { text: 'frection', confidence: 0.62 }, // sounds like fraction and friction
        { card: 'topic:friction', label: L.topics.friction.title },
        ...d.frictionAnswers.map(say),
      ],
    },
    {
      id: 'recover',
      title: d.titles.recover,
      blurb: d.titles.recoverBlurb,
      steps: [
        { action: 'start' },
        say(d.nameLine),
        { text: d.percentDoubt, confidence: 0.7 }, // not sure: Saathi checks first
        say(L.lex.yes[0]),
        say(r.q1Right),
        say(r.q2Wrong1),
        say(r.q2Wrong2),
        say(r.q2Right),
        say(r.q3DontKnow),
        say(r.q3Right),
      ],
    },
  ];
}
