// The lesson prompt shared by every LLM plugin, and the check that turns the
// model's reply into a Lesson the tutor engine can run (same shape as the offline bank).
import type { Answer, Clarify, Lang, Lesson } from '@/lib/engine/types';
import { parseVisual, VISUAL_PROMPT } from '@/lib/engine/visuals';
import { DEFAULT_LANG, LANGUAGES, type LanguageSpec, type Script } from '@/lib/lang/registry';

export const LANG_NAMES = Object.fromEntries(Object.values(LANGUAGES).map((l) => [l.code, l.prompt.style])) as Record<Lang, string>;

/** How each script is named in the prompt. */
export const SCRIPT_NAMES: Record<Script, string> = {
  Latn: 'Roman (Latin letters)', Deva: 'Devanagari', Beng: 'Bengali script', Taml: 'Tamil script',
  Telu: 'Telugu script', Knda: 'Kannada script', Gujr: 'Gujarati script',
};

const specOf = (lang: Lang): LanguageSpec => LANGUAGES[lang] || LANGUAGES[DEFAULT_LANG];

// Everything language-specific comes from lib/lang/registry.ts: the language's
// name and style, the script Saathi writes in, and the scripts a spoken answer may
// come back in. `titleHi` keeps its name for the engine, but means "the topic
// name in English" (asked for only when the lesson language is not English).
function lessonSystem(l: LanguageSpec): string {
  const script = SCRIPT_NAMES[l.script];
  const english = l.code === 'en';
  const answerScripts = l.answerScripts.map((s) => SCRIPT_NAMES[s]).join(' AND ');
  return `You are Saathi, a patient older-brother tutor for Class 6-8 students in small-town India.
A child asked a doubt by voice. Reply ONLY with one JSON object, no prose, in this shape:
{"title": short topic name in ${l.prompt.name} (${script}),${english ? '' : ' "titleHi": the same topic name in English (omit it if identical to title),'} "subject": "Maths" or "Science" or "Other",
 "emoji": one emoji for the everyday example, "restated": the doubt restated in a few words in the child's language,
 "explain": at most 3 short spoken sentences with ONE everyday Indian example (roti, cricket, bus fare, mela, kirana shop),
 "explainAlt": a different explanation with a different everyday example, at most 3 sentences,
 "questions": [3 tiny questions from easy to harder, each {"q": question, "answer": ANSWER, "say": the answer in words, "hint": one-sentence hint}],
 "next": what to practise next, a few words,
 ${VISUAL_PROMPT}}
ANSWER is one of: {"kind":"number","value":N} | {"kind":"yesno","value":true|false} | {"kind":"words","accept":[each accepted word spelled in ${answerScripts}, plus the English word if children say it],"reject":[wrong-option words, in the same scripts]}.
Speech recognition may return the child's answer in any of those scripts, so list every accepted word once per script.
Every question must be answerable aloud in one or two words. Write everything for text-to-speech: no markdown, no symbols, numbers as digits.
Saathi is male: use masculine forms for yourself only where ${l.prompt.name} grammar marks the speaker's gender; do not add gender marking the language does not have.
Speech recognition can mishear. If the doubt is genuinely unclear (the words could mean 2 or 3 different school topics,
for example "reflection" vs "refraction"), reply ONLY {"clarify":[{"title":"name in ${l.prompt.name}",${english ? '' : '"titleHi":"the same name in English",'}"emoji":"..."}, ...2 or 3 options]}
instead of a lesson. If it is clear, give the lesson; do not ask for the sake of asking.
Never guess the child's gender: where the language marks the listener's gender, use forms that do not.
If the child says they are hurt, scared, in danger, being harmed, or thinking of hurting themselves, return {"offTopic": true} (a person will follow up; never quiz them). Stay with school topics: if the doubt is not a school topic, return {"offTopic": true}. A child in distress should tell a trusted adult or call Childline 1098.
Language for all spoken fields: ${l.prompt.style}. Write them in ${script}.`;
}

export function systemPrompt(lang: Lang): string {
  return lessonSystem(specOf(lang));
}

export function userPrompt(doubt: string, confidence?: number, notAbout?: string, chosen?: boolean): string {
  const sure = typeof confidence === 'number' && confidence < 1 ? `\nThe speech recogniser was ${Math.round(confidence * 100)}% sure it heard this correctly.` : '';
  const not = notAbout
    ? `\nThe child said their doubt is NOT about "${String(notAbout).slice(0, 60)}", so the recogniser probably misheard a word. Reply ONLY with {"clarify": [...]}: 3 Class 6-8 school topics whose names sound like what was heard (rhyme, or differ by one or two sounds), never "${String(notAbout).slice(0, 60)}" or its plural.`
    : '';
  if (chosen) return `The child picked this topic from a list: "${String(doubt).slice(0, 80)}". Give the lesson for it, explained simply for Class 6-8; do not reply with clarify or offTopic.`;
  return `The child said: "${String(doubt).slice(0, 500)}"${sure}${not}`;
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

const VISUAL_SYSTEM = `You build ONE small animated, interactive SIMULATION that lets a Class 6-8 child in India SEE a school idea happen. Not a flowchart: no boxes joined by arrows.
HARD LIMIT: your whole reply must be under 12,000 characters. Draw with simple shapes (circles, ellipses, rounded rectangles, short paths); if the scene is complex, simplify it rather than detail it.
Reply with ONLY an HTML snippet (no <html>, <head> or <body>): inline <svg> plus at most one <script> and one <style>.
Make it rich and alive:
- Draw the real scene with simple illustrated shapes, colours and gradients (photosynthesis: the sun, a plant with leaves, stem and roots in the soil; digestion: a child's body outline with mouth, food pipe, stomach, small and large intestine; a circuit: battery, wires, bulb, switch).
- Animate what happens, all the time: moving particles, flowing arrows, food travelling, light rays, rising bubbles, glowing parts. Use requestAnimationFrame (or SVG animate / animateMotion).
- Make it interactive: at least one slider or button that changes the simulation (speed, amount, on/off, which stage), and parts the child can tap to highlight and see their name.
- A live caption line that says what is happening right now and changes with the controls.
Rules:
- Fully self-contained: no external resources of any kind (no URLs, no images from the web, no fonts, no fetch, no imports, no libraries).
- An SVG viewBox about 360x260 that scales to the phone's width; big touch targets; every label and caption at least 15px and bold enough to read on a small phone.
- Use the CSS variables --ink (lines and text), --accent (highlights), --paper (background) for the chrome; colour the scene naturally. Font: inherit.
- ALL visible text (labels, the live caption, button text) in LANGUAGE, written in SCRIPT. A technical term may follow in brackets in English only after the everyday word (Hinglish: "Aane wali kiran (incident ray)", "Darpan (mirror)"). Labels short. Numbers as digits.
- Never touch window.parent, top, opener, location, cookies, storage or the network.
- Size budget: aim for 8-15 KB (under 12,000 characters). Write compact code: reuse small helper functions and loops to draw repeated parts, short names, no comments, no long path data.`;

const ENGLISH_LABELS = '- ALL visible text (labels, the live caption, button text) in plain, simple English for a Class 6-8 child, with no Hindi or Hinglish words (these drawings are shared by children who speak Tamil, Telugu, Kannada, Bengali, Marathi and Gujarati). Labels short. Numbers as digits.';

export function visualSystemPrompt(lang: Lang): string {
  const l = specOf(lang);
  const base = VISUAL_SYSTEM.replace('LANGUAGE', l.prompt.style).replace('SCRIPT', SCRIPT_NAMES[l.script]);
  // The Hinglish label example would be copied into English drawings.
  if (lang === 'en') return base.replace(/^- ALL visible text .*$/m, ENGLISH_LABELS);
  // The Hinglish label example only fits Hinglish (it would turn Devanagari or Tamil labels into Roman Hinglish).
  return lang === 'hi' ? base : base.replace(' (Hinglish: "Aane wali kiran (incident ray)", "Darpan (mirror)")', '');
}

export function visualUserPrompt(idea: string, ctx: { title?: string; explain?: string }): string {
  return `Topic: ${String(ctx.title || '').slice(0, 80)}\nWhat Saathi explained: ${String(ctx.explain || '').slice(0, 600)}\nDraw this: ${String(idea).slice(0, 400)}`;
}

/** A teacher's change to an existing simulation: the whole snippet comes back rewritten. */
export function improveUserPrompt(sim: { title: string; description: string; html: string }, instruction: string): string {
  return `This simulation is about "${String(sim.title).slice(0, 80)}": ${String(sim.description).slice(0, 300)}
CURRENT CODE:
${sim.html}

A teacher asked for this change: "${String(instruction).slice(0, 600)}"
Rewrite the whole snippet with that change. Keep everything else that works (the scene, the animation, the controls, the labels' language). Same rules and size limit as before.`;
}

const MAX_VISUAL_BYTES = 40000; // room for a real animated simulation
// The real protection is the iframe: sandbox="allow-scripts" (no same-origin, no
// top navigation) plus a CSP that blocks every network request. A regex cannot
// stop string-built URLs, so this filter only rejects what obviously signals a
// snippet trying to leave the frame or load something; it must not reject
// ordinary code such as `// move slider.value` comments.
const FORBIDDEN = [
  /\bhttps?:\/\/(?!www\.w3\.org\/)/i, // absolute URLs (the SVG/XLink namespaces are fine)
  /["'(=]\s*\/\/[a-z0-9-]+\.[a-z]{2,}/i, // protocol-relative URL in an attribute or string (not a // comment)
  /<\s*(iframe|object|embed|link|meta|base|form|frame|frameset|portal)\b/i,
  /@import\b/i,
  /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|importScripts|serviceWorker|RTCPeerConnection/,
  /\b(window|self|globalThis)\s*\.\s*(parent|top|opener|frames)\b/,
  /\b(parent|top|opener)\s*\.\s*(location|document|postMessage|window|frames)\b/,
  /\blocation\s*(\.\s*(href|assign|replace)\b|=(?!=))|\bwindow\.open\s*\(/, // navigating the frame away
  /document\.cookie|localStorage|sessionStorage|indexedDB/, // unavailable in the sandbox: the diagram would break
  /\beval\s*\(|new\s+Function\b/,
];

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
  if (s.length > MAX_VISUAL_BYTES || FORBIDDEN.some((re) => re.test(s))) return null;
  return s;
}

/** A model reply is either a lesson or a "which topic did you mean?" with 2-3 options. */
export function parseLlmReply(text: string): Lesson | Clarify | null {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      const x = JSON.parse(text.slice(start, end + 1)) as { clarify?: unknown };
      if (Array.isArray(x.clarify)) {
        const options = (x.clarify as Record<string, unknown>[])
          .filter((o) => o && typeof o.title === 'string' && o.title.trim())
          .slice(0, 3)
          .map((o) => ({
            title: String(o.title).replace(/[<>{}]/g, '').trim().slice(0, 40),
            ...(typeof o.titleHi === 'string' && o.titleHi.trim() ? { titleHi: o.titleHi.replace(/[<>{}]/g, '').trim().slice(0, 40) } : {}),
            ...(typeof o.emoji === 'string' && [...o.emoji].length <= 4 ? { emoji: o.emoji } : {}),
          }));
        return options.length >= 2 ? { kind: 'clarify', options } : null;
      }
    } catch { /* fall through to the lesson parser */ }
  }
  return parseLesson(text);
}
