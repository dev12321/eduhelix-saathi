// Turns finished lessons into the parent / teacher view: a short spoken
// summary, strengths, weak spots and doubts Saathi could not answer.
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

export function childReport(sessions: Session[], name: string): ChildReport {
  const mine = sessions.filter((s) => s.name && s.name.toLowerCase() === name.toLowerCase());
  const lessons = mine.flatMap((s) => s.lessons).sort((a, b) => a.at.localeCompare(b.at));
  const unsure = mine.flatMap((s) => s.unsure);
  const stars = mine.reduce((n, s) => n + s.stars, 0);
  const correct = lessons.reduce((n, l) => n + l.correct, 0);
  const total = lessons.reduce((n, l) => n + l.total, 0);
  const strengths = lessons.filter((l) => l.total && l.correct / l.total >= 2 / 3).map((l) => l.title);
  const weak = lessons.filter((l) => l.total && l.correct / l.total < 2 / 3);

  let summary: string;
  if (!lessons.length) {
    summary = `${name} ne abhi koi lesson poora nahi kiya hai.`;
  } else {
    const topics = uniq(lessons.map((l) => l.title));
    summary = `Aaj ${name} ne ${topics.join(', ')} ke ${total} sawal kiye, ${correct} sahi.`;
    const lastWeak = weak[weak.length - 1];
    if (lastWeak) summary += ` ${lastWeak.title} mein thodi mehnat chahiye. Kal ${lastWeak.next || lastWeak.title} practice karein.`;
    else summary += ` Bahut accha kaam! Kal ${lessons[lessons.length - 1].next || 'agla topic'} try karein.`;
  }

  return {
    name,
    demo: mine.length > 0 && mine.every((s) => s.demo),
    stars, correct, total, lessons,
    strengths: uniq(strengths),
    weakSpots: weak.map((l) => ({ title: l.title, missed: l.missed })),
    unsure,
    summary,
    lastActive: mine.map((s) => s.updatedAt).sort().pop() || null,
  };
}

export function overview(sessions: Session[]): ChildReport[] {
  const names = uniq(sessions.filter((s) => s.name).map((s) => s.name as string));
  return names.map((n) => childReport(sessions, n)).sort((a, b) => String(b.lastActive).localeCompare(String(a.lastActive)));
}
