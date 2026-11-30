import { describe, expect, it } from 'vitest';
import { versionInfo } from '@/lib/version';

describe('build version', () => {
  it('shows version, commit and build time in IST', () => {
    const v = versionInfo({ NEXT_PUBLIC_SAATHI_VERSION: '0.2.0', NEXT_PUBLIC_SAATHI_COMMIT: 'f271faa9', NEXT_PUBLIC_SAATHI_BUILT: '2026-11-30T16:13:00.000Z' });
    expect(v.label).toBe('v0.2.0 · f271faa · 30 Nov, 21:43 IST');
    expect(v.commit).toBe('f271faa');
  });
  it('works without a commit (e.g. a plain docker compose build)', () => {
    const v = versionInfo({ NEXT_PUBLIC_SAATHI_VERSION: '0.2.0', NEXT_PUBLIC_SAATHI_BUILT: '2026-11-30T16:13:00.000Z' });
    expect(v.label).toBe('v0.2.0 · 30 Nov, 21:43 IST');
  });
});
