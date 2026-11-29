// Spoken numbers and fractions, driven entirely by the locale's NumberWords
// (plus the English locale's, since children say English numbers everywhere).
//
//   "ek sau bees" = 120   "do sau" = 200   "teen hazaar paanch sau" = 3500   "twenty four" = 24
//   "teen chauthai" = 3/4   "pauna" = 3/4   "dedh" = 1.5   "dhai sau" = 250   "saadhe teen" = 3.5
//   "a JOIN b" = a/b ("3 bata 8")   "b OUTOF a" = a/b ("8 mein se 3"; order read from size)
//   "do point paanch" = 2.5   digits of every script ("௩௦" = 30)
//   ambiguous words ("do" = give / 2) count only next to another number word.
import type { LangCode } from '@/lib/lang/registry';
import type { NumberWords } from '@/lib/locales/types';
import { langData } from './lang';

export type Quantity =
  | { type: 'number'; value: number; index: number }
  | { type: 'fraction'; n: number; d: number; value: number; index: number; /** said as "a part OUT OF a whole" */ of?: boolean };

type Tag =
  | { t: 'n'; v: number; word: boolean }
  | { t: 'amb'; v: number }
  | { t: 'mul'; v: number }
  | { t: 'frac'; n: number; d: number }
  | { t: 'val'; v: number } // dedh, dhai: a number that can be multiplied ("dedh sau")
  | { t: 'join' }
  | { t: 'outof' }
  | { t: 'point' }
  | { t: 'plusHalf' };

interface Grammar { table: Map<string, Tag>; maxLen: number }
const grammars = new Map<string, Grammar>();

function grammar(lang: LangCode | undefined): Grammar {
  const d = langData(lang);
  let g = grammars.get(d.code);
  if (g) return g;
  const table = new Map<string, Tag>();
  let maxLen = 1;
  const add = (word: string, tag: Tag) => {
    const n = d.norm(word);
    if (!n || table.has(n)) return; // the session language wins over English; first meaning wins
    table.set(n, tag);
    maxLen = Math.max(maxLen, n.split(' ').length);
  };
  const sources: NumberWords[] = d.en === d.L ? [d.L.num] : [d.L.num, d.en.num];
  // Structural words first, so "three quarters" is one phrase and "by" is a joiner.
  for (const num of sources) {
    for (const w of num.threeQuarter) add(w, { t: 'frac', n: 3, d: 4 });
    for (const w of num.half) add(w, { t: 'frac', n: 1, d: 2 });
    for (const w of num.quarter) add(w, { t: 'frac', n: 1, d: 4 });
    for (const w of num.oneAndHalf) add(w, { t: 'val', v: 1.5 });
    for (const w of num.twoAndHalf) add(w, { t: 'val', v: 2.5 });
    for (const w of num.hundred) add(w, { t: 'mul', v: 100 });
    for (const w of num.thousand) add(w, { t: 'mul', v: 1000 });
    for (const w of num.outOf) add(w, { t: 'outof' });
    for (const w of num.fractionJoiners) add(w, { t: 'join' });
    for (const w of num.decimal || []) add(w, { t: 'point' });
    for (const w of num.plusHalf || []) add(w, { t: 'plusHalf' });
  }
  for (const num of sources) for (const [w, v] of Object.entries(num.words)) add(w, { t: 'n', v, word: true });
  for (const num of sources) for (const [w, v] of Object.entries(num.ambiguous || {})) add(w, { t: 'amb', v });
  add('/', { t: 'join' });
  g = { table, maxLen };
  grammars.set(d.code, g);
  return g;
}

interface Lexeme { tag: Tag; start: number; end: number }

const isNumeric = (t: Tag) => t.t !== 'amb';

/** Numbers and fractions in a transcript, in spoken order. */
export function extractQuantities(text: string, lang?: LangCode): Quantity[] {
  const g = grammar(lang);
  const toks = langData(lang).toks(text);

  // 1. Lexemes: longest phrase first; digits ("10", "2.5") are numbers.
  const lex: Lexeme[] = [];
  for (let i = 0; i < toks.length;) {
    let hit: Lexeme | null = null;
    for (let len = Math.min(g.maxLen, toks.length - i); len >= 1 && !hit; len--) {
      const tag = g.table.get(toks.slice(i, i + len).join(' '));
      if (tag) hit = { tag, start: i, end: i + len - 1 };
    }
    if (!hit && /^\d+(\.\d+)?$/.test(toks[i])) hit = { tag: { t: 'n', v: Number(toks[i]), word: false }, start: i, end: i };
    if (hit) { lex.push(hit); i = hit.end + 1; } else i++;
  }

  // 2. Ambiguous words are numbers only next to a definite number word (or when said alone).
  const resolved: Lexeme[] = [];
  lex.forEach((l, k) => {
    if (l.tag.t !== 'amb') { resolved.push(l); return; }
    const prev = lex[k - 1], next = lex[k + 1];
    const near = (prev && prev.end === l.start - 1 && isNumeric(prev.tag)) || (next && next.start === l.end + 1 && isNumeric(next.tag));
    if (near || toks.length === 1) resolved.push({ ...l, tag: { t: 'n', v: l.tag.v, word: true } });
  });

  // 3. Compose numbers from adjacent lexemes.
  type Item =
    | { kind: 'num'; v: number; start: number; end: number }
    | { kind: 'frac'; n: number; d: number; start: number; end: number }
    | { kind: 'join' | 'outof'; start: number; end: number };
  const items: Item[] = [];
  let cur: { total: number; part: number; lastMul: number; start: number; end: number; tensWord: boolean; decimals: string | null; plusHalf: boolean } | null = null;
  let pendingHalf: number | null = null; // token index of "saadhe"
  const flush = () => {
    if (!cur) return;
    let v = cur.total + cur.part;
    if (cur.decimals) v = Number(`${Math.trunc(v)}.${cur.decimals}`);
    items.push({ kind: 'num', v, start: cur.start, end: cur.end });
    cur = null;
  };
  const adjacent = (l: Lexeme) => cur !== null && l.start === cur.end + 1;

  for (const l of resolved) {
    const tag = l.tag;
    if (tag.t === 'plusHalf') { flush(); pendingHalf = l.end; continue; }
    const half = pendingHalf !== null && pendingHalf === l.start - 1 ? 0.5 : 0;
    pendingHalf = null;
    switch (tag.t) {
      case 'n':
      case 'val': {
        const v = tag.v + half;
        const word = tag.t === 'val' || tag.word;
        if (cur && adjacent(l)) {
          if (cur.decimals !== null) {
            if (Number.isInteger(v) && v >= 0 && v <= 9) { cur.decimals += String(v); cur.end = l.end; continue; }
          } else if (cur.lastMul && cur.part === 0 && v < cur.lastMul) {
            cur.part = v; cur.end = l.end; cur.tensWord = word && v % 10 === 0 && v >= 20 && v < 100; continue; // "ek sau bees"
          } else if (cur.tensWord && word && v > 0 && v < 10) {
            cur.part += v; cur.end = l.end; cur.tensWord = false; continue; // "twenty four", "sau twenty four"
          }
        }
        flush();
        cur = { total: 0, part: v, lastMul: 0, start: half ? l.start - 1 : l.start, end: l.end, tensWord: word && v % 10 === 0 && v >= 20 && v < 100, decimals: null, plusHalf: Boolean(half) };
        continue;
      }
      case 'mul': {
        // "do sau" = 2 x 100; "ek sau bees hazaar" = 120 x 1000; "teen hazaar paanch sau" = 3000 + 5 x 100.
        if (cur && adjacent(l) && cur.decimals === null && tag.v !== cur.lastMul) {
          if (tag.v > cur.lastMul) cur.total = (cur.total + (cur.part || (cur.total ? 0 : 1))) * tag.v;
          else cur.total += (cur.part || 1) * tag.v;
          cur.part = 0; cur.lastMul = tag.v; cur.end = l.end; cur.tensWord = false;
          continue;
        }
        flush();
        cur = { total: tag.v, part: 0, lastMul: tag.v, start: l.start, end: l.end, tensWord: false, decimals: null, plusHalf: false };
        continue;
      }
      case 'point': {
        if (cur && adjacent(l) && cur.decimals === null) { cur.decimals = ''; cur.end = l.end; continue; }
        flush();
        continue;
      }
      case 'frac': {
        // "teen chauthai" = 3/4: a whole number right before a quarter / half word is its numerator.
        if (cur && adjacent(l) && tag.n === 1 && cur.decimals === null && Number.isInteger(cur.total + cur.part) && cur.total + cur.part > 0) {
          const n = cur.total + cur.part, start = cur.start;
          cur = null;
          items.push({ kind: 'frac', n, d: tag.d, start, end: l.end });
          continue;
        }
        flush();
        items.push({ kind: 'frac', n: tag.n, d: tag.d, start: l.start, end: l.end });
        continue;
      }
      case 'join':
      case 'outof':
        flush();
        items.push({ kind: tag.t, start: l.start, end: l.end });
        continue;
      default:
        flush();
    }
  }
  flush();

  // 4. "a JOIN b" and "b OUTOF a" into fractions.
  const out: Quantity[] = [];
  for (let k = 0; k < items.length; k++) {
    const a = items[k], op = items[k + 1], b = items[k + 2];
    if (a.kind === 'num' && op && (op.kind === 'join' || op.kind === 'outof') && b && b.kind === 'num' && op.start === a.end + 1 && b.start === op.end + 1) {
      let n = a.v, d = b.v;
      // "8 mein se 3" and "3 out of 8" both mean 3/8: the part is never bigger than the whole.
      if (op.kind === 'outof' && n > d) [n, d] = [d, n];
      if (d !== 0) {
        out.push({ type: 'fraction', n, d, value: n / d, index: a.start, ...(op.kind === 'outof' ? { of: true } : {}) });
        k += 2;
        continue;
      }
    }
    if (a.kind === 'num') out.push({ type: 'number', value: a.v, index: a.start });
    else if (a.kind === 'frac') out.push({ type: 'fraction', n: a.n, d: a.d, value: a.n / a.d, index: a.start });
  }
  return out;
}
