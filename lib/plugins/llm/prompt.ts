// The lesson prompt shared by every LLM plugin, and the check that turns the
// model's reply into a Lesson the tutor engine can run (same shape as the offline bank).
import type { Answer, Lang, Lesson } from '@/lib/engine/types';
import { parseVisual, VISUAL_PROMPT } from '@/lib/engine/visuals';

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
 "next": what to practise next, a few words,
 VISUAL}
ANSWER is one of: {"kind":"number","value":N} | {"kind":"yesno","value":true|false} | {"kind":"words","accept":[accepted words in Roman AND Devanagari spellings],"reject":[wrong-option words]}.
Every question must be answerable aloud in one or two words. Write everything for text-to-speech: no markdown, no symbols, numbers as digits.
Use masculine first-person Hindi verb forms for yourself ("samjhaata hoon").
Stay with school topics. If the doubt is not a school topic or is unsafe, return {"offTopic": true}.
Language for all spoken fields: LANGUAGE.`;

export function systemPrompt(lang: Lang): string {
  return SYSTEM.replace('LANGUAGE', LANG_NAMES[lang] || LANG_NAMES.hi).replace('VISUAL', VISUAL_PROMPT);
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
    questions: questions.map((q) => {
      const visual = parseVisual(q.visual);
      return { q: q.q as string, answer: q.answer as Answer, say: q.say as string, hint: q.hint as string, ...(visual ? { visual } : {}) };
    }),
    next: str(x.next) ? x.next : undefined,
    ...(parseVisual(x.visual) ? { visual: parseVisual(x.visual) as NonNullable<Lesson['visual']> } : {}),
    source: 'ai',
  };
}

// ---------- on-the-fly interactive diagrams ----------

const VISUAL_SYSTEM = `You draw ONE small interactive diagram that helps a Class 6-8 child in India understand a school idea.
Reply with ONLY an HTML snippet (no <html>, <head> or <body>): inline <svg> plus at most one <script> and one <style>.
Rules:
- Fully self-contained: no external resources of any kind (no URLs, no images from the web, no fonts, no fetch, no imports).
- Must be interactive: a slider, buttons or tappable parts that change the drawing, with a one-line live caption.
- Fits 320x220 CSS px, scales with viewBox, readable on a phone. Big touch targets.
- Use the CSS variables --ink (lines and text), --accent (highlights), --paper (background). Font: inherit.
- Labels short, in LANGUAGE. Numbers as digits.
- Never touch window.parent, top, opener, cookies, storage or the network. Under 12 KB.`;

export function visualSystemPrompt(lang: Lang): string {
  return VISUAL_SYSTEM.replace('LANGUAGE', LANG_NAMES[lang] || LANG_NAMES.hi);
}

export function visualUserPrompt(idea: string, ctx: { title?: string; explain?: string }): string {
  return `Topic: ${String(ctx.title || '').slice(0, 80)}\nWhat Saathi explained: ${String(ctx.explain || '').slice(0, 600)}\nDraw this: ${String(idea).slice(0, 200)}`;
}

const MAX_VISUAL_BYTES = 16000;
// The iframe's CSP already blocks all network access; this is a second line of defence.
const FORBIDDEN = /(?:https?:)?\/\/(?!www\.w3\.org\/)[a-z0-9-]+\.[a-z]{2,}\/?|<\s*(iframe|object|embed|link|meta|base|form|frame)\b|@import|\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|\bimport\s*\(|navigator\.|document\.cookie|localStorage|sessionStorage|indexedDB|\b(window|self|globalThis)\.(parent|top|opener|frames)\b|\b(parent|top|opener)\.(location|document|postMessage|window)\b|postMessage|\beval\s*\(|new\s+Function|importScripts|serviceWorker/i;

/** Extract the diagram snippet from a model reply; null if it is unsafe, too big or not markup. */
export function parseVisualHtml(text: string): string | null {
  let s = String(text || '').trim();
  const fence = s.match(/```(?:html|svg)?\s*\n([\s\S]*?)```/i);
  if (fence) s = fence[1].trim();
  else {
    const start = s.search(/<(svg|div|style|script|figure)\b/i);
    const end = Math.max(s.lastIndexOf('</svg>') + 6, s.lastIndexOf('</script>') + 9, s.lastIndexOf('</div>') + 6, s.lastIndexOf('</style>') + 8);
    if (start < 0 || end <= start) return null;
    s = s.slice(start, end).trim();
  }
  if (!/<svg\b/i.test(s) && !/<div\b/i.test(s)) return null;
  if (s.length > MAX_VISUAL_BYTES || FORBIDDEN.test(s)) return null;
  return s;
}
