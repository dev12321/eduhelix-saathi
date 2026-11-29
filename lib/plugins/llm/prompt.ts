// The lesson prompt shared by every LLM plugin, and the check that turns the
// model's reply into a Lesson the tutor engine can run (same shape as the offline bank).
import type { Answer, Lang, Lesson } from '@/lib/engine/types';

export const LANG_NAMES: Record<Lang, string> = {
  hi: 'Hinglish (Hindi written in Roman script, English technical terms kept)',
  mr: 'Marathi in Roman script mixed with English terms',
  ta: 'Tamil in Roman script mixed with English terms',
  bn: 'Bengali in Roman script mixed with English terms',
  en: 'simple Indian English',
};

const SYSTEM = `You are Saathi, a patient older-brother tutor for Class 6-8 students in small-town India.
A child asked a doubt by voice. Reply ONLY with one JSON object, no prose, in this shape:
{"title": short topic name in English, "titleHi": topic name in Hindi (Devanagari), "subject": "Maths" or "Science" or "Other",
 "emoji": one emoji for the everyday example, "restated": the doubt restated in a few words in the child's language,
 "explain": at most 3 short spoken sentences with ONE everyday Indian example (roti, cricket, bus fare, mela, kirana shop),
 "explainAlt": a different explanation with a different everyday example, at most 3 sentences,
 "questions": [3 tiny questions from easy to harder, each {"q": question, "answer": ANSWER, "say": the answer in words, "hint": one-sentence hint}],
 "next": what to practise next, a few words}
ANSWER is one of: {"kind":"number","value":N} | {"kind":"yesno","value":true|false} | {"kind":"words","accept":[accepted words in Roman AND Devanagari spellings],"reject":[wrong-option words]}.
Every question must be answerable aloud in one or two words. Write everything for text-to-speech: no markdown, no symbols, numbers as digits.
Use masculine first-person Hindi verb forms for yourself ("samjhaata hoon").
Stay with school topics. If the doubt is not a school topic or is unsafe, return {"offTopic": true}.
Language for all spoken fields: LANGUAGE.`;

export function systemPrompt(lang: Lang): string {
  return SYSTEM.replace('LANGUAGE', LANG_NAMES[lang] || LANG_NAMES.hi);
}

export function userPrompt(doubt: string): string {
  return `The child said: "${String(doubt).slice(0, 500)}"`;
}

const str = (x: unknown): x is string => typeof x === 'string' && x.length > 0;

function validAnswer(a: unknown): a is Answer {
  const x = a as Record<string, unknown>;
  if (!x || typeof x !== 'object') return false;
  switch (x.kind) {
    case 'number': return typeof x.value === 'number';
    case 'yesno': return typeof x.value === 'boolean';
    case 'words': return Array.isArray(x.accept) && x.accept.length > 0 && x.accept.every(str) && (x.reject === undefined || (Array.isArray(x.reject) && x.reject.every(str)));
    default: return false;
  }
}

/** Extract and validate the lesson JSON from a model reply. Null for off-topic, malformed or wrong-shape replies. */
export function parseLesson(text: string): Lesson | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let x: Record<string, unknown>;
  try { x = JSON.parse(text.slice(start, end + 1)); } catch { return null; }
  if (!x || x.offTopic) return null;
  if (!str(x.title) || !str(x.explain) || !str(x.explainAlt) || !Array.isArray(x.questions) || !x.questions.length) return null;
  const questions = (x.questions as Record<string, unknown>[]).slice(0, 3);
  if (!questions.every((q) => q && str(q.q) && str(q.say) && str(q.hint) && validAnswer(q.answer))) return null;
  return {
    id: 'ai-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
    title: x.title,
    titleHi: str(x.titleHi) ? x.titleHi : undefined,
    subject: str(x.subject) ? x.subject : 'Other',
    emoji: str(x.emoji) ? x.emoji : '💡',
    restated: str(x.restated) ? x.restated : undefined,
    explain: x.explain,
    explainAlt: x.explainAlt,
    questions: questions.map((q) => ({ q: q.q as string, answer: q.answer as Answer, say: q.say as string, hint: q.hint as string })),
    next: str(x.next) ? x.next : undefined,
    source: 'ai',
  };
}
