// Sarvam Translate for the Indian languages an LLM writes poorly (see translateVia in
// lib/lang/registry.ts): the AI tutor writes in English and every line the child
// sees or hears is translated here. One request per turn (lines joined), nothing
// cached, and null on any failure so the caller can fall back.
import { KEY_HEADER } from '@/lib/plugins/keys';
import { envValue } from '@/lib/plugins/config';
import { LANGUAGES, type LangCode } from '@/lib/lang/registry';

const URL_ = 'https://api.sarvam.ai/translate';
/** Keeps line breaks and writes proper native script (mayura's colloquial mode mixes in English). */
const MODEL = 'sarvam-translate:v1';
const MAX_INPUT = 1900; // the model takes up to 2000 characters
const TIMEOUT_MS = 15_000;

export interface Via { key: string; target: string; lang: LangCode }

/**
 * Saathi's name in each translated language. Translators render "Saathi" as சாதி in
 * Tamil, which means "caste", so the name is protected with a placeholder and put back
 * in the right spelling.
 */
const NAME: Partial<Record<LangCode, string>> = { ta: 'சாத்தி', te: 'సాథీ', kn: 'ಸಾಥಿ', bn: 'সাথী', mr: 'साथी', gu: 'સાથી' };
const PLACEHOLDER = '{{1}}';
const CHILD = '{{2}}';
const SCRIPT_RANGE: Record<string, RegExp> = {
  Deva: /^[\u0900-\u097F\s\-]+$/u, Beng: /^[\u0980-\u09FF\s\-]+$/u, Taml: /^[\u0B80-\u0BFF\s\-]+$/u,
  Telu: /^[\u0C00-\u0C7F\s\-]+$/u, Knda: /^[\u0C80-\u0CFF\s\-]+$/u, Gujr: /^[\u0A80-\u0AFF\s\-]+$/u,
};

/** Sarvam settings when this language is translated from English, else null. */
export function translatesVia(lang: LangCode, headers: Headers, env = process.env): Via | null {
  const spec = LANGUAGES[lang];
  const target = spec?.stt.sarvam;
  if (spec?.translateVia !== 'sarvam' || !target) return null;
  const key = headers.get(KEY_HEADER + 'sarvam')?.trim() || envValue(env, 'SARVAM_API_KEY');
  return key ? { key, target, lang } : null;
}


async function call(input: string, target: string, key: string): Promise<string | null> {
  try {
    const r = await fetch(URL_, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'api-subscription-key': key },
      body: JSON.stringify({ input, source_language_code: 'en-IN', target_language_code: target, model: MODEL, mode: 'formal', speaker_gender: 'Male', numerals_format: 'international' }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!r.ok) { console.warn(`[translate:sarvam] HTTP ${r.status}`); return null; }
    const d = (await r.json()) as { translated_text?: string };
    return typeof d.translated_text === 'string' ? d.translated_text : null;
  } catch (err) {
    console.warn('[translate:sarvam] failed:', (err as Error).message);
    return null;
  }
}

/** Translates each line from English; null if Sarvam failed. Empty lines stay empty. */
export async function translateLines(lines: string[], target: string, key: string, lang?: LangCode, childName?: string | null): Promise<string[] | null> {
  const name = lang ? NAME[lang] : undefined;
  // The child's name must not be translated as a word (Kiran = ray, Asha = hope).
  const child = childName && /^[\p{L}\p{M}]{2,30}$/u.test(childName) && !/^saathi$/i.test(childName) ? childName : null;
  const childRe = child ? new RegExp(`(^|[^\\p{L}])${child.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'giu') : null;
  const clean = lines.map((l) => {
    let one = String(l || '').replace(/\s*\n\s*/g, ' ').trim();
    if (name) one = one.replace(/\bSaathi\b/gi, PLACEHOLDER);
    if (childRe) one = one.replace(childRe, (_m, pre: string) => pre + CHILD);
    return one;
  });
  // No cache: every reply is translated fresh (only the offline tutor reuses fixed lines).
  const out: (string | null)[] = clean.map((l) => (!l ? '' : null));
  const todo = [...new Set(clean.filter((l) => l))];
  if (todo.length) {
    let got: string[] | null = null;
    const joined = todo.join('\n');
    if (todo.length === 1 || joined.length <= MAX_INPUT) {
      const t = await call(joined, target, key);
      if (t === null) return null;
      const parts = t.split('\n').map((x) => x.trim()).filter((x, i, a) => x || i < a.length - 1);
      if (parts.length === todo.length) got = parts;
    }
    if (!got) {
      // Merged or too long: one line at a time (in parallel).
      const each = await Promise.all(todo.map((l) => call(l.slice(0, 2000), target, key)));
      if (each.some((x) => x === null)) return null;
      got = each as string[];
    }
    const byLine = new Map(todo.map((l, i) => [l, got![i]] as const));
    clean.forEach((l, i) => { if (l) out[i] = byLine.get(l) ?? null; });
  }
  return out.map((x) => {
    let t = x ?? '';
    if (name) t = t.split(PLACEHOLDER).join(name);
    if (child) t = t.split(CHILD).join(child);
    return t;
  });
}

/**
 * Translates what the child sees and hears in a live reply (the tutor's JSON):
 * say, card labels, the topic title (its English stays as titleEn) and simulation
 * captions. Returns the new JSON and the English `say` (kept for the tutor's
 * memory), or null when Sarvam failed.
 */
export async function translateLiveReply(text: string, via: Via, childName?: string | null): Promise<{ text: string; english: string } | null> {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) return null;
  let x: Record<string, unknown>;
  try { x = JSON.parse(text.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; }
  const english = typeof x.say === 'string' ? x.say : '';
  const slots: { get: () => unknown; set: (v: string) => void }[] = [];
  const add = (obj: Record<string, unknown> | null | undefined, k: string) => {
    if (obj && typeof obj[k] === 'string' && (obj[k] as string).trim()) slots.push({ get: () => obj[k], set: (v) => { obj[k] = v; } });
  };
  add(x, 'say');
  if (Array.isArray(x.cards)) for (const c of x.cards as Record<string, unknown>[]) if (c && typeof c === 'object') add(c, 'label');
  const topic = x.topic && typeof x.topic === 'object' ? (x.topic as Record<string, unknown>) : null;
  if (topic && typeof topic.title === 'string') {
    topic.titleEn = topic.titleEn || topic.title;
    // The school-book term the tutor gave beats translating one word on its own.
    // Only if it really is in the child's script (a Tamil word on a Telugu screen is worse than a translation).
    const range = SCRIPT_RANGE[LANGUAGES[via.lang]?.script ?? ''];
    const native = typeof topic.native === 'string' ? topic.native.trim() : '';
    if (native && range?.test(native)) topic.title = native;
    else add(topic, 'title');
  }
  const sim = x.sim && typeof x.sim === 'object' ? (x.sim as Record<string, unknown>) : null;
  add(sim, 'caption');
  if (Array.isArray(x.learned)) {
    const learned = x.learned as unknown[];
    learned.forEach((l, i) => { if (typeof l === 'string' && l.trim()) slots.push({ get: () => learned[i], set: (v) => { learned[i] = v; } }); });
  }
  if (sim?.new && typeof sim.new === 'object') add(sim.new as Record<string, unknown>, 'caption');
  if (!slots.length) return { text, english };
  const out = await translateLines(slots.map((s) => String(s.get())), via.target, via.key, via.lang, childName);
  if (!out) return null;
  slots.forEach((s, i) => s.set(out[i] || String(s.get())));
  return { text: JSON.stringify(x), english };
}
