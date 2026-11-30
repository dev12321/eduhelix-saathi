import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { db } from '@/lib/server/db';
import { setEmbedder } from '@/lib/server/embed';
import {
  getSimulation, listVersions, nearDuplicate, revertSimulation, saveSimulation, searchSimulations, updateSimulation,
} from '@/lib/server/simulations';

// A fake embedder: one axis per topic word, so similarity is predictable.
const AXES = ['plant', 'sun', 'food', 'stomach', 'mirror', 'light'];
const fake = async (t: string) => {
  const v = AXES.map((w) => (t.toLowerCase().includes(w) ? 1 : 0));
  const n = Math.hypot(...v) || 1;
  return v.map((x) => x / n);
};

const svg = (label: string) => `<svg viewBox="0 0 10 10"><text>${label}</text></svg>`;

// Its own database: other test files share the default one and must not see these rows.
process.env.DATA_DIR = path.join(os.tmpdir(), `saathi-lib-test-${process.pid}-${Date.now()}`);

beforeEach(() => { db().exec('DELETE FROM simulation_versions; DELETE FROM simulations;'); setEmbedder(fake); });
afterAll(() => setEmbedder(null));

describe('simulation library search', () => {
  it('ranks by meaning and never crosses languages', async () => {
    await saveSimulation({ lang: 'hi', title: 'Photosynthesis', description: 'A plant under the sun makes food', tags: ['plant', 'sun'], idea: 'plant sun food', html: svg('p'), provider: 'anthropic' });
    await saveSimulation({ lang: 'hi', title: 'Digestion', description: 'Food travels to the stomach', tags: ['stomach'], idea: 'stomach', html: svg('d'), provider: 'anthropic' });
    await saveSimulation({ lang: 'ta', title: 'Photosynthesis', description: 'A plant under the sun makes food', tags: ['plant'], idea: 'plant sun food', html: svg('t'), provider: 'anthropic' });
    const hits = await searchSimulations({ lang: 'hi', query: 'how does a plant make food from the sun' });
    expect(hits[0].title).toBe('Photosynthesis');
    expect(hits[0].score).toBeGreaterThan(0.9);
    expect(hits.every((h) => h.lang === 'hi')).toBe(true);
  });

  it('falls back to key words when the embedder is unavailable', async () => {
    await saveSimulation({ lang: 'hi', title: 'Plane mirror', description: 'Reflection of light in a mirror', tags: ['mirror'], idea: 'light reflects off a plane mirror', html: svg('m'), provider: null });
    setEmbedder(async () => null);
    const hits = await searchSimulations({ lang: 'hi', query: 'mirror reflection' });
    expect(hits[0]?.title).toBe('Plane mirror');
  });

  it('lists everything for an empty query', async () => {
    await saveSimulation({ lang: 'hi', title: 'A', description: 'plant', tags: [], idea: 'a', html: svg('a'), provider: null });
    await saveSimulation({ lang: 'en', title: 'B', description: 'sun', tags: [], idea: 'b', html: svg('b'), provider: null });
    expect((await searchSimulations({ query: '' })).length).toBe(2);
  });
});

describe('simulation versions', () => {
  it('an update keeps the old version and a revert brings it back', async () => {
    const id = await saveSimulation({ lang: 'hi', title: 'Photosynthesis', description: 'plant sun', tags: ['plant'], idea: 'plant', html: svg('v1'), provider: 'anthropic' });
    const v2 = await updateSimulation(id, { html: svg('v2'), tags: ['plant', 'leaf'] }, 'bigger sun');
    expect(v2?.version).toBe(2);
    expect(getSimulation(id)?.html).toContain('v2');
    expect(getSimulation(id)?.tags).toEqual(['plant', 'leaf']);
    const versions = listVersions(id);
    expect(versions.map((v) => v.version)).toEqual([2, 1]);
    expect(versions[0].note).toBe('bigger sun');
    const back = await revertSimulation(id, 1);
    expect(back?.version).toBe(3);
    expect(getSimulation(id)?.html).toContain('v1');
  });

  it('finds a near-identical stored simulation before a new one is drawn', async () => {
    const a = await saveSimulation({ lang: 'hi', title: 'Photosynthesis', description: 'plant sun food', tags: [], idea: 'x', html: svg('1'), provider: null });
    expect((await nearDuplicate({ lang: 'hi', title: 'How plants make food', description: 'plant sun food', tags: [] }))?.id).toBe(a);
    expect(await nearDuplicate({ lang: 'hi', title: 'Digestion', description: 'stomach', tags: [] })).toBeNull();
    expect(await nearDuplicate({ lang: 'ta', title: 'How plants make food', description: 'plant sun food', tags: [] })).toBeNull();
  });
});
