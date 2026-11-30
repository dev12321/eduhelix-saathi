// Local sentence embeddings for the simulation library: a small English model
// (all-MiniLM-L6-v2, 8-bit, ~23 MB) run on the CPU with Transformers.js. No key,
// no network at run time in Docker (the model is downloaded at build time).
// Simulations are described in English by the LLM, so an English model is enough.
// Any failure returns null and the library falls back to key-word matching.
type Embedder = (text: string) => Promise<number[] | null>;

const MODEL = () => process.env.EMBED_MODEL || 'Xenova/all-MiniLM-L6-v2';

let override: Embedder | null = null;
let loading: Promise<((t: string) => Promise<number[]>) | null> | null = null;
let warned = false;

/** Tests swap the model for a fake (null restores the real one). */
export function setEmbedder(fn: Embedder | null): void {
  override = fn;
}

async function load(): Promise<((t: string) => Promise<number[]>) | null> {
  try {
    const tf = await import('@huggingface/transformers');
    if (process.env.EMBED_CACHE_DIR) tf.env.cacheDir = process.env.EMBED_CACHE_DIR;
    if (process.env.EMBED_OFFLINE === '1') tf.env.allowRemoteModels = false;
    const fe = await tf.pipeline('feature-extraction', MODEL(), { dtype: 'q8' });
    return async (t: string) => {
      const out = await fe(t, { pooling: 'mean', normalize: true });
      return Array.from(out.data as Float32Array);
    };
  } catch (err) {
    if (!warned) console.warn('[embed] model unavailable, using key words:', (err as Error).message);
    warned = true;
    return null;
  }
}

/** A unit-length vector for a text, or null when embeddings are off or failed. */
export async function embed(text: string): Promise<number[] | null> {
  if (override) return override(text);
  if (process.env.SAATHI_EMBED === 'off') return null;
  loading ??= load();
  const fn = await loading;
  if (!fn) return null;
  try {
    return await fn(String(text).slice(0, 2000));
  } catch (err) {
    console.warn('[embed] failed:', (err as Error).message);
    return null;
  }
}

/** Start loading the model early (first search would otherwise wait for it). */
export function warmEmbedder(): void {
  if (!override && process.env.SAATHI_EMBED !== 'off') loading ??= load();
}

export function cosine(a: number[], b: number[]): number {
  if (a.length !== b.length || !a.length) return 0;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}
