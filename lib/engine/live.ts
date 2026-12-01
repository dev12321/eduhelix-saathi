// Live AI mode: the LLM runs every turn of the conversation. This file is pure:
// it builds the prompt from the session (recent conversation, the child, the
// topic and score, simulations from the library that may fit) and turns the
// model's JSON reply into the same TurnOutput the screen already shows. The
// route makes the call, searches the library and starts any new drawing.
import { getLocale } from '@/lib/locales';
import { DEFAULT_LANG, LANGUAGES, type LanguageSpec } from '@/lib/lang/registry';
import { makePolicy } from './policy';
import { nameInSpokenScript } from './tutor';
import { parseVisual } from './visuals';
import type { Card, ChatMessage, Lang, Mood, Session, TurnOutput, Visual } from './types';

/** Messages kept in the session and sent with each turn. */
export const LIVE_HISTORY = 16;
/** Below this speech-recogniser confidence, Saathi was not sure what it heard (a miss). */
const UNSURE_HEARING = 0.5;

/** What the prompt needs to know about a library simulation. */
export interface LibraryHit { id: number; lang: string; title: string; description: string; tags: string[]; score: number }
/** A new simulation the model asked for (the route draws and saves it). */
export interface SimRequest { title: string; description: string; tags: string[]; idea: string }

export interface LiveInput { text: string; confidence?: number; tapped?: boolean; /** The child just opened Saathi: greet them (nothing said yet). */ opening?: boolean; /** The child just changed the language: ask the last question again in it. */ relang?: boolean }

const MOODS: Mood[] = ['warm', 'cheerful', 'calm', 'excited', 'encouraging', 'playful'];
const SCRIPT_NAMES: Record<string, string> = {
  Latn: 'Roman (Latin letters)', Deva: 'Devanagari', Beng: 'Bengali script', Taml: 'Tamil script',
  Telu: 'Telugu script', Knda: 'Kannada script', Gujr: 'Gujarati script',
};
const specOf = (lang: Lang): LanguageSpec => LANGUAGES[lang] || LANGUAGES[DEFAULT_LANG];
const clean = (x: unknown, max: number): string => (typeof x === 'string' ? x.replace(/[<>{}]/g, '').replace(/\s+/g, ' ').trim().slice(0, max) : '');
const now = () => new Date().toISOString();

function system(target: LanguageSpec, viaEnglish = false): string {
  // Translated languages: the tutor writes English, Sarvam translates it for the child.
  const l = viaEnglish ? LANGUAGES.en : target;
  const script = SCRIPT_NAMES[l.script];
  // A sample card in the reply's own language (the model copies whatever example it is shown).
  const exampleCard = l.code === 'hi' ? '"ek example do"' : l.code === 'hi-deva' ? '"एक उदाहरण दो"' : l.code === 'en' ? '"give me an example"' : `a card asking for an example, written in ${l.prompt.name}`;
  const nativeExample = target.code === 'ta' ? ' (for example ஒளிச்சேர்க்கை for Photosynthesis)' : '';
  const translated = viaEnglish
    ? `\n- The child's language is ${target.prompt.name}. They may speak ${target.prompt.name} or English. Write everything (say, cards, titles, captions) in simple, plain English: it is translated into ${target.prompt.name} for them automatically. Keep sentences short and clear so they translate well, and do not mix in ${target.prompt.name} words. The one exception: when you give "topic", also add "native": the topic's usual name in ${target.prompt.name} school books, written in ${SCRIPT_NAMES[target.script]}${nativeExample}.`
    : '';
  return `You are Saathi, a warm, patient older-brother tutor talking by VOICE with a Class 6-8 child in small-town India.
This is a live conversation: you see what was said so far and reply to what the child just said.
How to talk:
- Reply to exactly what the child said. If they ask a question, answer THAT question first, simply, then carry on. If they answer your question, judge it yourself (speech recognition mishears, so be generous with near-misses and other scripts), tell them warmly, then go on. If they want another topic, switch.
- Very short: the child may read slowly. At most 2 short sentences (about 25 words in all) before your question, then the question as its own sentence. One idea at a time, with an everyday Indian example (roti, cricket, bus fare, mela, kirana shop).
- Teach by asking: after explaining, ask one small question they can answer aloud in a few words. Never say "wrong"; encourage. If they are stuck twice, give the answer kindly and try the idea another way.
- There is no fixed lesson plan and no set number of questions. You decide how to teach the topic and when it is done: keep going (new examples, a different angle, a slightly harder question) until the child shows they really understand it, by answering correctly in their own words or explaining it back to you. Only then wrap up with a one-line recap and set "topicDone". If they want to stop or change topic, follow them.
- If you do not know their name yet, ask for it once, kindly; never insist.
- Never guess the child's gender from their name. Where the language marks the listener's gender, use forms that do not (Hinglish: "kya seekhna hai?", not "seekhna chahogi/chahoge"), unless the child has told you.
- Keep the child safe. If they say they are hurt, scared, in danger, being harmed by someone, or thinking of hurting themselves: do not teach or quiz. Reply gently that they did the right thing to tell you and that it is not their fault, and that they should tell a trusted adult (a parent, a teacher) now or call Childline on 1098 (free, any time). Set "distress": true.
- Otherwise stay with school learning, and gently steer other talk back to it.
- Language: ${l.prompt.style}. Write in ${script}.${translated}
- Write the cards, the topic title and captions in the same language as "say" (${l.prompt.name}, in ${script}), never in another language. Write for text-to-speech: no markdown, no lists, no symbols, numbers as digits. Saathi is male: use masculine forms for yourself only where ${l.prompt.name} grammar marks the speaker.
Pictures (show one only when it really helps; it stays on screen until you change or hide it):
- SIMULATIONS for anything physical that happens or moves (plants, the body, light, sound, forces, electricity, magnets, water cycle, states of matter, the solar system): first look at LIBRARY below. If one fits what you are teaching, use it: "sim":{"use":ID,"caption":"..."}. Otherwise ask for a new one: "sim":{"new":{"title":"English topic name","description":"one English sentence: what the simulation shows","tags":["3 to 6 English keywords"],"idea":"English drawing instruction for the artist: the real scene drawn as pictures (not a flowchart), what moves, and one slider or button the child uses"},"caption":"..."}. A new one takes a minute to draw: keep talking meanwhile. "caption" is one short line telling the child what to try, in the same language as "say".
- MATHS pictures (instant): "visual": {"kind":"fraction","parts":N,"shaded":K,"shape":"roti"|"pizza"|"bar"} | {"kind":"percent","shaded":0-100} | {"kind":"area","w":1-10,"h":1-10,"unit":"m"} | {"kind":"share","total":N,"groups":G,"emoji":"🍬"} | {"kind":"number-line","min":A,"max":B,"marks":[{"value":X,"label":"short"}]}.
- To clear the screen: "sim":{"hide":true}.
Reply ONLY with one JSON object, no prose:
{"say": what you say,
 "mood": "warm"|"cheerful"|"calm"|"excited"|"encouraging"|"playful",
 "name": the child's first name ONLY in the turn they tell it,
 "topic": {"title": topic name in ${l.prompt.name} (${script}), "titleEn": the same in English, "emoji": one emoji, "subject": "Maths"|"Science"|"Other"} when a topic starts or changes, else omit,
 "check": {"question": the question you had asked, "correct": true|false} ONLY when the child just replied to a question you asked ("I don't know", a guess or no real answer counts as "correct": false),
 "topicDone": true when you wrap up a topic,
 "learned": with "topicDone" only: 2 or 3 very short lines (under 8 words each) of what the child can now explain, in the same language as "say", written as the child would say them,
 "confused": true when you could not make sense of what the child said, or had to ask them to say it again or confirm what they meant,
 "cards": up to 3 short tappable replies you write for this moment (answer choices for the question you just asked, ${exampleCard}, a next topic), each {"label": "...", "emoji": "..."}, or []. The child talks by voice, so buttons are a help, not the way to talk: usually send []. Send them only when the child is stuck (they missed twice in a row, could not confirm what they meant, or said they do not know) or when picking is clearly easier than saying (choosing the next topic after a recap),
 "sim": ... (see above, optional), "visual": ... (optional),
 "unsure": true only if you could not help with their question,
 "distress": true only when the child may be unsafe (see above)}`;
}

export interface LiveOptions {
  /** The tutor writes English and the reply is translated for the child (Sarvam). */
  viaEnglish?: boolean;
  /** Language of library simulations to offer and accept (English for translated languages). */
  simLang?: string;
}

export function livePrompt(s: Session, input: LiveInput, hits: LibraryHit[], o: LiveOptions = {}): { system: string; user: string } {
  const l = specOf(s.lang);
  const lines: string[] = [];
  lines.push(`CHILD: ${s.name ? `first name ${s.name}` : 'name not known yet'}. Stars so far: ${s.stars}. Topics finished: ${s.lessons.slice(-6).map((x) => `${x.title} (${x.correct}/${x.total})`).join(', ') || 'none'}.`);
  lines.push(s.live ? `CURRENT TOPIC: ${s.live.title}. Their answers so far: ${s.live.correct} right of ${s.live.total}.` : 'CURRENT TOPIC: none yet.');
  lines.push(`MISSES IN A ROW (wrong, unclear or "I don't know"): ${s.stuck || 0}.`);
  const v = s.visualNow;
  lines.push(`ON SCREEN: ${!v ? 'nothing' : v.kind === 'custom' ? `simulation${v.simId ? ` #${v.simId}` : ''} (${clean(v.caption || v.idea, 80)})` : `a ${v.kind} picture`}.`);
  const lib = hits.filter((h) => h.lang === (o.simLang ?? s.lang)).slice(0, 5);
  lines.push(lib.length
    ? `LIBRARY (ready-made simulations in this language that may fit; match is 0-1):\n${lib.map((h) => `#${h.id} ${clean(h.title, 80)}: ${clean(h.description, 200)}${h.tags.length ? ` [${h.tags.map((t) => clean(t, 30)).join(', ')}]` : ''} (match ${h.score.toFixed(2)})`).join('\n')}`
    : 'LIBRARY: no ready-made simulation fits.');
  const chat = (s.chat || []).slice(-LIVE_HISTORY);
  lines.push(chat.length ? `CONVERSATION SO FAR:\n${chat.map((m) => `${m.who === 'child' ? 'Child' : 'Saathi'}: ${m.text}`).join('\n')}` : 'CONVERSATION SO FAR: (just started)');
  const sure = typeof input.confidence === 'number' && input.confidence < 1 ? ` (speech recogniser ${Math.round(input.confidence * 100)}% sure)` : '';
  lines.push(input.opening
    ? `THE CHILD JUST OPENED SAATHI (nothing said yet). Greet them warmly in one or two short sentences, say you are Saathi, and ask their first name. Write it only in ${o.viaEnglish ? 'English' : l.prompt.name}${o.viaEnglish || l.code === 'en' ? ' (a plain English greeting such as "Hello", no Hindi words)' : ''}. No cards, no topic.`
    : input.relang ? `THE CHILD JUST SWITCHED THE LANGUAGE TO ${o.viaEnglish ? `${l.prompt.name} (you still write English; it is translated)` : l.prompt.name}. Say your last question again, briefly, ${o.viaEnglish ? 'in simple English' : `only in ${l.prompt.name}`}. Do not start a new topic and do not set "check".`
    : input.tapped ? `THE CHILD TAPPED: "${clean(input.text, 120)}"` : `THE CHILD JUST SAID${sure}: "${clean(input.text, 500)}"`);
  return { system: system(l, o.viaEnglish), user: lines.join('\n\n') };
}

function parseJson(text: string): Record<string, unknown> | null {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  try {
    const x = JSON.parse(text.slice(a, b + 1));
    return x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch { return null; }
}

function push(s: Session, m: ChatMessage) {
  if (!m.text) return;
  s.chat = [...(s.chat || []), m].slice(-LIVE_HISTORY);
}

/** Moves a topic's result into the lesson history (stars, parent report). */
function record(s: Session, done: boolean, learned: string[] = []) {
  const t = s.live;
  if (!t) return;
  if (t.total > 0 || done) {
    // The tutor ends a topic when the child has understood it: a star, if they answered anything right.
    if (done && t.correct > 0 && t.correct >= makePolicy().starMinCorrect) s.stars += 1;
    s.lessons.push({
      topicId: 'live:' + t.title.toLowerCase().replace(/\s+/g, '-').slice(0, 40),
      title: t.title, subject: t.subject, emoji: t.emoji,
      correct: t.correct, total: t.total, missed: t.missed, at: now(), source: 'ai', ...(learned.length ? { learned } : {}),
    });
  }
  s.live = null;
}

/**
 * Applies the model's reply to the session. Returns what to show and, when the
 * model asked for a new simulation, what to draw. Never throws: a broken reply
 * becomes a gentle "say that again".
 */
export function applyLiveReply(s: Session, text: string, input: LiveInput, hits: LibraryHit[], o: LiveOptions & { english?: string } = {}): { out: TurnOutput; sim: SimRequest | null } {
  const L = getLocale(s.lang);
  s.turns += 1;
  const x = parseJson(String(text || ''));
  const say = clean(x?.say, 1200); // room for translated text (Indian scripts run longer)
  if (!x || !say) {
    // Keep the conversation as it was; the child just says it again.
    if (!input.opening) s.stuck = (s.stuck || 0) + 1;
    return { out: output(s, L.msg.notUnderstood, 'calm', [], input.text, null), sim: null };
  }
  if (!input.opening && !input.relang) push(s, { who: 'child', text: clean(input.text, 300) });
  // The tutor's own words go back to it next turn (English for translated languages).
  push(s, { who: 'saathi', text: clean(o.english, 700) || say });

  const name = clean(x.name, 30).split(' ')[0];
  if (name && /\p{L}/u.test(name)) s.name = nameInSpokenScript(name, s.lang);

  const topic = x.topic && typeof x.topic === 'object' ? (x.topic as Record<string, unknown>) : null;
  let title = clean(topic?.title, 80);
  if (s.lang === 'en' && title) {
    // English shows the English name only (the model sometimes writes "Gharshan (Friction)").
    const en = clean(topic?.titleEn, 80);
    const inBrackets = title.match(/^.+?\(\s*([A-Za-z][A-Za-z \-']*)\s*\)$/);
    title = en || (inBrackets ? inBrackets[1].trim() : title);
  }
  const sameTopic = (a: { title: string; titleEn?: string } | null | undefined) => {
    if (!a) return false;
    const en = clean(topic?.titleEn, 80).toLowerCase();
    return a.title === title || (Boolean(en) && (a.titleEn || '').toLowerCase() === en);
  };
  if (title && !sameTopic(s.live)) {
    record(s, false);
    const titleEn = clean(topic?.titleEn, 80), emoji = clean(topic?.emoji, 8), subject = clean(topic?.subject, 20);
    s.live = { title, ...(titleEn ? { titleEn } : {}), ...(emoji ? { emoji } : {}), ...(subject ? { subject } : {}), correct: 0, total: 0, missed: [] };
  }

  const check = x.check && typeof x.check === 'object' ? (x.check as Record<string, unknown>) : null;
  if (check && typeof check.correct === 'boolean') {
    s.live ??= { title: clean(input.text, 40) || '?', correct: 0, total: 0, missed: [] };
    s.live.total += 1;
    if (check.correct) s.live.correct += 1;
    else s.live.missed.push(clean(check.question, 120) || '?');
  }
  // Misses in a row (told to the tutor, which decides when answer buttons help).
  const heardBadly = typeof input.confidence === 'number' && input.confidence < UNSURE_HEARING && !input.tapped;
  if (input.opening) s.stuck = 0;
  else if (input.relang) { /* not an answer */ }
  else if (check?.correct === true) s.stuck = 0;
  else if (check?.correct === false || x.confused === true || heardBadly) s.stuck = (s.stuck || 0) + 1;

  // Pictures: a library simulation it was offered, a new one, a maths picture, or hide.
  let sim: SimRequest | null = null;
  const sx = x.sim && typeof x.sim === 'object' ? (x.sim as Record<string, unknown>) : null;
  const caption = clean(sx?.caption, 240);
  if (sx?.hide === true) s.visualNow = null;
  else if (sx && sx.use !== undefined && sx.use !== null && sx.use !== '' && Number.isInteger(Number(sx.use))) {
    const useId = Number(sx.use); // the model sometimes sends "12"
    const h = hits.find((k) => k.id === useId && k.lang === (o.simLang ?? s.lang));
    if (h) s.visualNow = { kind: 'custom', idea: h.description || h.title, simId: h.id, ...(caption ? { caption } : {}) };
  } else if (sx?.new && typeof sx.new === 'object') {
    const n = sx.new as Record<string, unknown>;
    const idea = clean(n.idea, 400);
    if (idea) {
      sim = {
        title: clean(n.title, 80) || s.live?.titleEn || s.live?.title || 'Simulation',
        description: clean(n.description, 300),
        tags: Array.isArray(n.tags) ? [...new Set(n.tags.map((t) => clean(t, 30).toLowerCase()).filter(Boolean))].slice(0, 8) : [],
        idea,
      };
      s.visualNow = { kind: 'custom', idea, ...(caption || clean(n.caption, 240) ? { caption: caption || clean(n.caption, 240) } : {}) };
    }
  }
  const pic = x.visual ? parseVisual(x.visual) : null;
  if (pic && pic.kind !== 'custom') s.visualNow = pic;

  const done = x.topicDone === true;
  const shown = s.live;
  if (x.unsure === true) s.unsure.push({ doubt: clean(input.text, 200), at: now(), reason: 'ai-failed' });
  if (x.distress === true) s.unsure.push({ doubt: clean(input.text, 200), at: now(), reason: 'distress' }); // for the teacher's review
  // The tutor decides when buttons help (see the prompt); it is told the misses in a row.
  const cards: Card[] = Array.isArray(x.cards)
    ? (x.cards as Record<string, unknown>[]).filter((c) => c && typeof c === 'object').slice(0, 3)
      .map((c) => ({ label: clean(c.label, 80), emoji: clean(c.emoji, 8) }))
      .filter((c) => c.label)
      .map((c) => ({ label: c.label, ...(c.emoji ? { emoji: c.emoji } : {}), value: 'say:' + c.label }))
    : [];
  const learned = done && Array.isArray(x.learned) ? (x.learned as unknown[]).map((l) => clean(l, 80)).filter(Boolean).slice(0, 3) : [];
  const score = shown ? { correct: shown.correct, total: shown.total } : null;
  if (done) { record(s, true, learned); s.stuck = 0; }
  const mood = MOODS.includes(x.mood as Mood) ? (x.mood as Mood) : 'warm';
  const out = output(s, say, mood, cards, input.text, done ? 'recap' : null, shown);
  out.show.score = score;
  if (learned.length) out.show.learned = learned;
  return { out, sim };
}

function output(s: Session, say: string, mood: Mood, cards: Card[], heard: string, event: 'recap' | null, topic = s.live): TurnOutput {
  const out: TurnOutput = {
    say, lang: s.lang, mood, state: 'ask', listen: true, rate: 1,
    show: {
      title: topic?.title ?? null,
      titleHi: null,
      subtitle: topic?.titleEn && s.lang !== 'en' && topic.titleEn.toLowerCase() !== topic.title.toLowerCase() ? topic.titleEn : null,
      emoji: event === 'recap' ? '⭐' : topic?.emoji ?? null,
      subject: topic?.subject ?? null,
      cards,
      stars: s.stars,
      progress: null,
      heard: heard || null,
      name: s.name,
      visual: (s.visualNow as Visual | null | undefined) ?? null,
    },
    event,
  };
  s.state = 'ask';
  s.last = out;
  s.updatedAt = now();
  return out;
}
