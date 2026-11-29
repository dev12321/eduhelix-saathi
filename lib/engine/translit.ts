// Rough Brahmic-script to Roman transliteration, used to write a child's name in
// the script Saathi speaks (Hinglish is Roman) and to compare a Roman-script word
// with a native-script one. The Indic Unicode blocks share one layout (inherited
// from ISCII), so one table indexed by the offset inside the block covers
// Devanagari, Bengali, Gurmukhi, Gujarati, Oriya, Tamil, Telugu, Kannada and Malayalam.

const BLOCKS = [0x0900, 0x0980, 0x0a00, 0x0a80, 0x0b00, 0x0b80, 0x0c00, 0x0c80, 0x0d00];

const VOWELS: Record<number, string> = {
  0x05: 'a', 0x06: 'aa', 0x07: 'i', 0x08: 'ee', 0x09: 'u', 0x0a: 'oo', 0x0b: 'ri',
  0x0e: 'e', 0x0f: 'e', 0x10: 'ai', 0x11: 'o', 0x12: 'o', 0x13: 'o', 0x14: 'au',
};
const CONSONANTS: Record<number, string> = {
  0x15: 'k', 0x16: 'kh', 0x17: 'g', 0x18: 'gh', 0x19: 'ng',
  0x1a: 'ch', 0x1b: 'chh', 0x1c: 'j', 0x1d: 'jh', 0x1e: 'ny',
  0x1f: 't', 0x20: 'th', 0x21: 'd', 0x22: 'dh', 0x23: 'n',
  0x24: 't', 0x25: 'th', 0x26: 'd', 0x27: 'dh', 0x28: 'n', 0x29: 'n',
  0x2a: 'p', 0x2b: 'ph', 0x2c: 'b', 0x2d: 'bh', 0x2e: 'm',
  0x2f: 'y', 0x30: 'r', 0x31: 'r', 0x32: 'l', 0x33: 'l', 0x34: 'l', 0x35: 'v',
  0x36: 'sh', 0x37: 'sh', 0x38: 's', 0x39: 'h',
  0x58: 'k', 0x59: 'kh', 0x5a: 'g', 0x5b: 'z', 0x5c: 'r', 0x5d: 'rh', 0x5e: 'f', 0x5f: 'y',
};
const SIGNS: Record<number, string> = {
  0x3e: 'a', 0x3f: 'i', 0x40: 'ee', 0x41: 'u', 0x42: 'oo', 0x43: 'ri',
  0x46: 'e', 0x47: 'e', 0x48: 'ai', 0x4a: 'o', 0x4b: 'o', 0x4c: 'au', 0x57: '',
};
const VIRAMA = 0x4d;
const NASAL: Record<number, string> = { 0x01: 'n', 0x02: 'n', 0x03: 'h' };

function offset(ch: string): number | null {
  const cp = ch.codePointAt(0) as number;
  for (const b of BLOCKS) if (cp >= b && cp < b + 0x80) return cp - b;
  return null;
}

const NUKTA_OFFSET = 0x3c;
/** A nukta changes the sound: ज़ = z, फ़ = f, ड़ = r, ढ़ = rh, क़ = q, ख़ = kh, ग़ = g, য় = y. */
const NUKTA_SOUND: Record<string, string> = { j: 'z', ph: 'f', d: 'r', dh: 'rh', k: 'q', kh: 'kh', g: 'g', y: 'y' };

/** One word (or several) in any Brahmic script to lowercase Roman; other characters pass through. */
export function toLatin(text: string): string {
  return text.normalize('NFC').split(/(\s+)/).map(word).join('');
}

function word(w: string): string {
  if (!w.trim()) return w;
  let out = '';
  let pendingA = false; // a consonant's inherent "a", dropped before a sign or virama
  let lastCons = -1; // where the last consonant starts in `out`, for a following nukta
  const chars = [...w];
  for (let i = 0; i < chars.length; i++) {
    const o = offset(chars[i]);
    if (o === null) { if (pendingA) out += 'a'; pendingA = false; out += chars[i]; continue; }
    if (o in CONSONANTS) { if (pendingA) out += 'a'; lastCons = out.length; out += CONSONANTS[o]; pendingA = true; continue; }
    if (o === NUKTA_OFFSET && lastCons >= 0) { out = out.slice(0, lastCons) + (NUKTA_SOUND[out.slice(lastCons)] ?? out.slice(lastCons)); continue; }
    if (o in SIGNS) { out += SIGNS[o]; pendingA = false; continue; }
    if (o === VIRAMA) { pendingA = false; continue; }
    if (o in VOWELS) { if (pendingA) out += 'a'; out += VOWELS[o]; pendingA = false; continue; }
    if (o in NASAL) { if (pendingA) out += 'a'; out += NASAL[o]; pendingA = false; continue; }
    if (pendingA) out += 'a';
    pendingA = false; // nukta, digits, marks: nothing
  }
  // Word-final inherent "a" is silent in most names (अमन = aman); a final long vowel is written short (रीना = reena, लक्ष्मी = lakshmi).
  return out.replace(/ee$/, 'i').replace(/oo$/, 'u');
}

/** A rough sound skeleton of a Roman-script word, so "frikshan", "phrikshan" and "fricshun" come close. */
export function skeleton(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/[^a-z]/g, '')
    .replace(/[ts]ion/g, 'shan').replace(/[ts]ian/g, 'shan') // Indian English "-shan": reflection ~ रिफ्लेक्शन
    .replace(/ph/g, 'f').replace(/([kgcjtdbs])h/g, '$1')
    .replace(/q/g, 'k').replace(/x/g, 'ks').replace(/z/g, 'j').replace(/w/g, 'v').replace(/c(?=[eiy])/g, 's').replace(/c/g, 'k')
    .replace(/ee/g, 'i').replace(/oo/g, 'u')
    .replace(/(.)\1+/g, '$1');
}
