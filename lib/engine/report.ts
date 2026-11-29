// Turns finished lessons into the parent / teacher view: a short spoken
// summary (in the locale's words), strengths, weak spots and doubts Saathi could
// not answer. Results are pooled per topic, so a topic is either a strength or a
// weak spot, never both.
import { getLocale } from '@/lib/locales';
import type { LangCode } from '@/lib/lang/registry';
import { DEFAULT_POLICY, type TutorPolicy } from './policy';
import type { LessonRecord, Session, UnsureDoubt } from './types';

export interface ChildReport {
  name: string;
  demo: boolean;
  stars: number;
  correct: number;
  total: number;
  lessons: LessonRecord[];
  strengths: string[];
  weakSpots: { title: string; missed: string[] }[];
  unsure: UnsureDoubt[];
  summary: string;
  lastActive: string | null;
}

const uniq = <T,>(a: T[]) => [...new Set(a)];
const key = (name: string) => name.normalize('NFC').trim().toLocaleLowerCase();

/**
 * lang: the language of the spoken summary; by default the language of the child's
 * most recent session.
 */
export function childReport(sessions: Session[], name: string, lang?: LangCode, policy: TutorPolicy = DEFAULT_POLICY): ChildReport {
  const mine = sessions.filter((s) => s.name && key(s.name) === key(name));
  const lessons = mine.flatMap((s) => s.lessons).sort((a, b) => a.at.localeCompare(b.at));
  const unsure = mine.flatMap((s) => s.unsure);
  const stars = mine.reduce((n, s) => n + s.stars, 0);
  const correct = lessons.reduce((n, l) => n + l.correct, 0);
  const total = lessons.reduce((n, l) => n + l.total, 0);
  const latest = [...mine].sort((a, b) => a.updatedAt.localeCompare(b.updatedAt)).pop();
  const L = getLocale(lang || latest?.lang || 'hi');

  // Pool every lesson of a topic: the latest title, all right answers, every missed question.
  const byTopic = new Map<string, { title: string; correct: number; total: number; missed: string[]; at: string; next?: string }>();
  for (const l of lessons) {
    const t = byTopic.get(l.topicId) || { title: l.title, correct: 0, total: 0, missed: [], at: l.at };
    t.title = l.title; t.correct += l.correct; t.total += l.total; t.missed.push(...l.missed); t.at = l.at; t.next = l.next;
    byTopic.set(l.topicId, t);
  }
  const topics = [...byTopic.values()].filter((t) => t.total > 0);
  const strong = topics.filter((t) => t.correct / t.total >= policy.strongRatio);
  const weak = topics.filter((t) => t.correct / t.total < policy.strongRatio).sort((a, b) => a.at.localeCompare(b.at));

  let summary: string;
  if (!lessons.length) {
    summary = L.msg.report.none(name);
  } else {
    summary = L.msg.report.did({ name, topics: uniq(lessons.map((l) => l.title)).join(', '), correct, total });
    const lastWeak = weak[weak.length - 1];
    // A weak topic is practised again itself; "next" is only for a topic that went well.
    if (lastWeak) summary += ' ' + L.msg.report.needsPractice(lastWeak.title);
    else summary += ' ' + L.msg.report.wellDone(lessons[lessons.length - 1].next || lessons[lessons.length - 1].title);
  }

  return {
    name,
    demo: mine.length > 0 && mine.every((s) => s.demo),
    stars, correct, total, lessons,
    strengths: uniq(strong.map((t) => t.title)),
    weakSpots: weak.map((t) => ({ title: t.title, missed: uniq(t.missed) })),
    unsure,
    summary,
    lastActive: mine.map((s) => s.updatedAt).sort().pop() || null,
  };
}

export function overview(sessions: Session[], lang?: LangCode): ChildReport[] {
  const names = new Map<string, string>();
  for (const s of sessions) if (s.name && !names.has(key(s.name))) names.set(key(s.name), s.name);
  return [...names.values()].map((n) => childReport(sessions, n, lang)).sort((a, b) => String(b.lastActive).localeCompare(String(a.lastActive)));
}
