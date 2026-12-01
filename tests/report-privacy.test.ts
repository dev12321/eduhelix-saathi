import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET } from '@/app/api/report/route';
import { putSession } from '@/lib/engine/store';
import { newSession } from '@/lib/engine/tutor';

afterEach(() => vi.unstubAllEnvs());
const kid = (id: string, name: string) => { const s = newSession({ id, lang: 'en' }); s.name = name; putSession(s); };
const names = async (url: string, pin?: string) => {
  const r = await GET(new Request(url, { headers: pin ? { 'x-saathi-teacher-pin': pin } : {} }));
  return { status: r.status, names: ((await r.json()).children as { name: string }[]).map((c) => c.name) };
};

describe("children's names are private", () => {
  test('a phone sees only the children who used it', async () => {
    kid('aaaaaaaa-1111-privacy', 'Meena'); kid('bbbbbbbb-2222-privacy', 'Arun');
    const r = await names('http://x/api/report?ids=aaaaaaaa-1111-privacy');
    expect(r.names).toEqual(['Meena']);
    expect((await names('http://x/api/report')).names).toEqual([]); // no ids: nobody
  });
  test('the whole class needs the teacher PIN when the site has one', async () => {
    kid('cccccccc-3333-privacy', 'Ravi');
    vi.stubEnv('TEACHER_PIN', '4321');
    expect((await names('http://x/api/report?all=1')).status).toBe(401);
    expect((await names('http://x/api/report?all=1', '0000')).status).toBe(401);
    const ok = await names('http://x/api/report?all=1', '4321');
    expect(ok.status).toBe(200);
    expect(ok.names).toContain('Ravi');
  });
});
