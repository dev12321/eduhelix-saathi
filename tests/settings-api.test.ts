import { afterEach, describe, expect, test, vi } from 'vitest';
import { GET, PUT } from '@/app/api/settings/route';
import { ROLE_DEFAULTS } from '@/lib/plugins/llm/choices';
import { saveAiSettings } from '@/lib/server/ai-settings';

afterEach(() => { vi.unstubAllEnvs(); saveAiSettings({ chat: ROLE_DEFAULTS.chat, sim: ROLE_DEFAULTS.sim }); });
const put = (ai: object, pin?: string) => PUT(new Request('http://x/api/settings', { method: 'PUT', headers: { 'content-type': 'application/json', ...(pin ? { 'x-saathi-teacher-pin': pin } : {}) }, body: JSON.stringify({ ai }) }));

describe('site-wide AI settings', () => {
  test('anyone can read them: defaults, in plain words with no model names', async () => {
    const v = await (await GET(new Request('http://x/api/settings'))).json();
    expect(v.ai).toEqual(ROLE_DEFAULTS);
    expect(JSON.stringify(v.choices)).not.toMatch(/claude|haiku|sonnet|opus/i);
  });

  test('changing them needs the teacher PIN when the site has one', async () => {
    vi.stubEnv('TEACHER_PIN', '1234');
    expect((await put({ chat: { model: 'best', effort: 'high' } })).status).toBe(401);
    expect((await put({ chat: { model: 'best', effort: 'high' } }, '9999')).status).toBe(401);
    const ok = await put({ chat: { model: 'best', effort: 'high' } }, '1234');
    expect(ok.status).toBe(200);
    expect((await ok.json()).ai).toEqual({ chat: { model: 'best', effort: 'high' }, sim: ROLE_DEFAULTS.sim });
  });

  test('a broken request is refused', async () => {
    const r = await PUT(new Request('http://x/api/settings', { method: 'PUT', body: 'nope' }));
    expect(r.status).toBe(400);
  });
});
