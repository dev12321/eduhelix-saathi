// Language understanding for Hinglish / Hindi speech transcripts.
// Chrome's hi-IN recogniser returns a mix of Devanagari, Latin script and digits
// ("फ्रैक्शन क्या होता है", "fraction ka matlab", "2 बटा 4"), so every matcher
// here accepts all three.

const DEVANAGARI_DIGITS = '०१२३४५६७८९';

export function normalize(text: unknown): string {
  return String(text || '')
    .toLowerCase()
    .replace(/[०-९]/g, (d: string) => String(DEVANAGARI_DIGITS.indexOf(d)))
    .replace(/[़]/g, '') // nukta: ज़्यादा -> ज्यादा
    .replace(/[^\p{L}\p{M}\p{N}/.\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokens(text: unknown): string[] {
  return normalize(text).split(' ').filter(Boolean);
}

// Does the normalised text contain this phrase as whole word(s)?
export function hasPhrase(norm: string, phrase: string): boolean {
  const p = normalize(phrase);
  if (!p) return false;
  return (' ' + norm + ' ').includes(' ' + p + ' ');
}

function firstIndexOf(norm: string, phrases: string[]): number {
  let best = -1;
  const padded = ' ' + norm + ' ';
  for (const ph of phrases) {
    const i = padded.indexOf(' ' + normalize(ph) + ' ');
    if (i >= 0 && (best < 0 || i < best)) best = i;
  }
  return best;
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur: number[] = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

// ---------- yes / no / don't know / repeat ----------

const YES = ['haan', 'haa', 'han', 'ha', 'hanji', 'haanji', 'हां', 'हाँ', 'हा', 'हान', 'yes', 'yeah', 'yep', 'sahi', 'सही', 'ji', 'जी', 'bilkul', 'बिल्कुल', 'ok', 'okay', 'ओके', 'theek', 'ठीक', 'correct', 'right'];
const NO = ['nahi', 'nahin', 'nai', 'nhi', 'नहीं', 'नही', 'no', 'nope', 'galat', 'गलत', 'na', 'ना', 'wrong'];
const DONT_KNOW = ['pata nahi', 'pta nahi', 'pata nahin', 'नहीं पता', 'पता नहीं', 'nahi pata', 'nahin pata', "don't know", 'dont know', 'i don t know', 'maloom nahi', 'मालूम नहीं', 'nahi aata', 'नहीं आता'];
const REPEAT = ['phir se', 'fir se', 'फिर से', 'dobara', 'दोबारा', 'repeat', 'again', 'ek baar aur', 'एक बार और'];
const SLOWER = ['dheere', 'dhire', 'धीरे', 'slow', 'slowly', 'aaram se'];

export function yesNo(text: string): boolean | null {
  const norm = normalize(text);
  if (isDontKnow(text)) return null;
  const y = firstIndexOf(norm, YES);
  const n = firstIndexOf(norm, NO);
  if (y < 0 && n < 0) return null;
  if (y < 0) return false;
  if (n < 0) return true;
  return y < n; // whichever the child said first
}

export function isDontKnow(text: string): boolean {
  const norm = normalize(text);
  return DONT_KNOW.some((p) => hasPhrase(norm, p));
}

export function isRepeatRequest(text: string): boolean {
  const norm = normalize(text);
  if (tokens(text).length > 6) return false; // a long sentence is a real doubt
  return REPEAT.some((p) => hasPhrase(norm, p));
}

export function isSlowerRequest(text: string): boolean {
  const norm = normalize(text);
  if (tokens(text).length > 6) return false;
  return SLOWER.some((p) => hasPhrase(norm, p));
}

// ---------- numbers and fractions ----------

const NUMBER_WORDS: Record<string, number> = {
  // Devanagari
  'शून्य': 0, 'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'पंच': 5, 'छह': 6, 'छः': 6, 'छे': 6, 'छ': 6,
  'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'ग्यारह': 11, 'बारह': 12, 'तेरह': 13, 'चौदह': 14, 'पंद्रह': 15, 'पन्द्रह': 15,
  'सोलह': 16, 'सत्रह': 17, 'अठारह': 18, 'उन्नीस': 19, 'बीस': 20, 'चौबीस': 24, 'पच्चीस': 25, 'तीस': 30,
  'चालीस': 40, 'उनचास': 49, 'पचास': 50, 'साठ': 60, 'सत्तर': 70, 'अस्सी': 80, 'नब्बे': 90,
  // Roman Hindi
  shunya: 0, ek: 1, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, chhah: 6, che: 6, saat: 7, sat: 7,
  aath: 8, ath: 8, nau: 9, das: 10, gyarah: 11, barah: 12, terah: 13, chaudah: 14, pandrah: 15, solah: 16,
  satrah: 17, atharah: 18, unnis: 19, bees: 20, chaubis: 24, pachis: 25, pachchis: 25, tees: 30, chalis: 40,
  unchas: 49, pachas: 50, saath: 60, sattar: 70, assi: 80, nabbe: 90,
  // English
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
// "do" is also the Hindi word for "give", so it only counts as 2 next to a number context.
const AMBIGUOUS_NUMBER_WORDS: Record<string, number> = { do: 2 };
const HUNDRED = ['sau', 'सौ', 'hundred'];
const FRACTION_JOINERS = ['/', 'by', 'बटा', 'बटे', 'बाय', 'bata', 'bate', 'upon', 'over', 'ओवर', 'out of'];
const HALF = ['aadha', 'adha', 'आधा', 'आधी', 'half', 'aadhi'];
const QUARTER = ['chauthai', 'चौथाई', 'quarter'];

function wordValue(tok: string, prev?: string, next?: string): number | null {
  if (/^\d+(\.\d+)?$/.test(tok)) return Number(tok);
  if (tok in NUMBER_WORDS) return NUMBER_WORDS[tok];
  if (tok in AMBIGUOUS_NUMBER_WORDS) {
    const near = [prev, next].filter((t): t is string => Boolean(t));
    const numericNeighbour = near.some((t) => /^\d/.test(t) || t in NUMBER_WORDS || FRACTION_JOINERS.includes(t) || HUNDRED.includes(t) || t === 'aur' || t === 'और');
    if (numericNeighbour || (!prev && !next)) return AMBIGUOUS_NUMBER_WORDS[tok];
  }
  return null;
}

// Returns [{type:'number', value, index}] and [{type:'fraction', n, d, value, index}] in spoken order.
export type Quantity =
  | { type: 'number'; value: number; index: number }
  | { type: 'fraction'; n: number; d: number; value: number; index: number };

interface RawItem { value?: number; fraction?: [number, number]; tokStart: number; tokEnd: number }

export function extractQuantities(text: string): Quantity[] {
  const raw = normalize(text).replace(/(\d)\s*\/\s*(\d)/g, '$1 / $2');
  const toks = raw.split(' ').filter(Boolean);
  // Pass 1: numbers, merging "do sau" -> 200 and "twenty four" -> 24.
  const items: RawItem[] = [];
  for (let i = 0; i < toks.length; i++) {
    const v = wordValue(toks[i], toks[i - 1], toks[i + 1]);
    if (v === null) {
      if (HUNDRED.includes(toks[i])) {
        const last = items[items.length - 1];
        if (last && last.value !== undefined && last.tokEnd === i - 1) { last.value *= 100; last.tokEnd = i; }
        else items.push({ value: 100, tokStart: i, tokEnd: i });
      } else if (HALF.includes(toks[i])) {
        items.push({ fraction: [1, 2], tokStart: i, tokEnd: i });
      } else if (QUARTER.includes(toks[i])) {
        items.push({ fraction: [1, 4], tokStart: i, tokEnd: i });
      }
      continue;
    }
    const last = items[items.length - 1];
    if (last && last.value !== undefined && last.tokEnd === i - 1 && last.value % 10 === 0 && last.value >= 20 && v < 10) {
      last.value += v; last.tokEnd = i; // twenty four
    } else {
      items.push({ value: v, tokStart: i, tokEnd: i });
    }
  }
  // Pass 2: "a by b", "a / b", "a बटा b" -> fractions.
  const out: Quantity[] = [];
  for (let k = 0; k < items.length; k++) {
    const a = items[k], b = items[k + 1];
    if (a.fraction) {
      out.push({ type: 'fraction', n: a.fraction[0], d: a.fraction[1], value: a.fraction[0] / a.fraction[1], index: a.tokStart });
      continue;
    }
    if (a.value !== undefined && b && b.value !== undefined && b.tokStart - a.tokEnd >= 2 && b.tokStart - a.tokEnd <= 3) {
      const between = toks.slice(a.tokEnd + 1, b.tokStart).join(' ');
      if (FRACTION_JOINERS.includes(between) && b.value !== 0) {
        out.push({ type: 'fraction', n: a.value as number, d: b.value, value: (a.value as number) / b.value, index: a.tokStart });
        k++;
        continue;
      }
    }
    out.push({ type: 'number', value: a.value as number, index: a.tokStart });
  }
  return out;
}

// ---------- is this a question? ----------

const QUESTION_WORDS = ['kya', 'kyaa', 'kaise', 'kaisa', 'kaisi', 'kyun', 'kyon', 'kyu', 'kaun', 'kitna', 'kitne', 'kitni', 'kab', 'kahan', 'samjhao', 'batao',
  'क्या', 'कैसे', 'कैसा', 'क्यों', 'क्यूं', 'कौन', 'कितना', 'कितने', 'कब', 'कहाँ', 'कहां', 'समझाओ', 'बताओ',
  'what', 'how', 'why', 'who', 'when', 'where', 'which', 'explain'];

/** A spoken name is short and never a question; a doubt usually has a question word. */
export function looksLikeQuestion(text: string): boolean {
  if (/[?？]/.test(String(text))) return true;
  const toks = tokens(text);
  if (toks.some((t) => QUESTION_WORDS.includes(t))) return true;
  return toks.filter((t) => !NAME_FILLERS.has(t)).length > 3;
}

// ---------- first name ----------

const NAME_FILLERS = new Set<string>(['mera', 'meri', 'naam', 'name', 'is', 'my', 'hai', 'he', 'h', 'main', 'mai', 'hoon', 'hun', 'i', 'am', 'im', 'ji',
  'मेरा', 'नाम', 'है', 'मैं', 'हूं', 'हूँ', 'जी', 'namaste', 'नमस्ते', 'hello', 'hi', 'saathi', 'साथी', 'mujhe', 'log', 'kehte', 'bulate', 'मुझे', 'कहते', 'बुलाते', 'लोग']);

export function extractFirstName(text: string): string | null {
  const t = tokens(text).filter((w) => !NAME_FILLERS.has(w) && !/^\d+$/.test(w));
  if (!t.length) return null;
  const w = t[0];
  if (w.length > 20) return null;
  return /^[a-z]/.test(w) ? w[0].toUpperCase() + w.slice(1) : w;
}

