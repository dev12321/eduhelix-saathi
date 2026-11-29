import { afterEach, describe, expect, test, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
const SNIPPET = '<svg viewBox="0 0 10 10"><circle r="3"/></svg><script>requestAnimationFrame(()=>{})</script>';
const slowClaude = (ms: number, counter: { n: number }) => vi.fn(async () => {
  counter.n += 1;
  await new Promise((r) => setTimeout(r, ms));
  return new Response(JSON.stringify({ content: [{ type: 'text', text: SNIPPET }], stop_reason: 'end_turn' }), { status: 200 });
});
const H = { 'content-type': 'application/json', 'x-saathi-key-anthropic': 'k-test' };

describe('drawing a diagram is a background job (a slow drawing never hits the proxy timeout)', () => {
  test('a slow drawing answers 202 "pending" quickly, then GET ?id= returns it when ready', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '30');
    const c = { n: 0 };
    vi.stubGlobal('fetch', slowClaude(150, c));
    const { POST, GET } = await import('@/app/api/visual/route');
    const res = await POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea: 'slow idea ' + Math.random(), title: 'T', lang: 'hi' }) }));
    expect(res.status).toBe(202);
    const { id, status } = await res.json();
    expect(status).toBe('pending');
    expect((await GET(new Request(`http://x/api/visual?id=${id}`))).status).toBe(202);
    await new Promise((r) => setTimeout(r, 250));
    const done = await GET(new Request(`http://x/api/visual?id=${id}`));
    expect(done.status).toBe(200);
    expect((await done.json()).html).toBe(SNIPPET);
    expect(c.n).toBe(1);
  });

  test('a fast drawing still answers 200 directly', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    vi.stubGlobal('fetch', slowClaude(10, { n: 0 }));
    const { POST } = await import('@/app/api/visual/route');
    const res = await POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea: 'fast idea ' + Math.random(), lang: 'hi' }) }));
    expect(res.status).toBe(200);
    expect((await res.json()).html).toBe(SNIPPET);
  });

  test('the drawing instruction is not cut at 200 characters', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    const f = slowClaude(5, { n: 0 });
    vi.stubGlobal('fetch', f);
    const { POST } = await import('@/app/api/visual/route');
    const idea = 'A '.repeat(150) + 'END';
    await POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea, lang: 'hi' }) }));
    expect(String((f.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain('END');
  });

  test('a lesson with a simulation starts drawing it at once; the browser\'s request then joins that job', async () => {
    vi.stubEnv('VISUAL_WAIT_MS', '2000');
    const c = { n: 0 };
    const idea = 'digestive sim ' + Math.random();
    const lessonJson = JSON.stringify({ title: 'Digestion', explain: 'e', explainAlt: 'a', visual: { kind: 'custom', idea, caption: 'Slider hilao' }, questions: [{ q: 'q?', answer: { kind: 'yesno', value: true }, say: 'haan', hint: 'h' }] });
    vi.stubGlobal('fetch', vi.fn(async (_u: unknown, init?: RequestInit) => {
      c.n += 1;
      const isVisual = String(init?.body).includes('You build ONE small animated');
      if (isVisual) await new Promise((r) => setTimeout(r, 40));
      return new Response(JSON.stringify({ content: [{ type: 'text', text: isVisual ? SNIPPET : lessonJson }], stop_reason: 'end_turn' }), { status: 200 });
    }));
    const turnRoute = await import('@/app/api/turn/route');
    const visualRoute = await import('@/app/api/visual/route');
    const turn = async (b: object) => (await turnRoute.POST(new Request('http://x/api/turn', { method: 'POST', headers: H, body: JSON.stringify(b) }))).json();
    const st = await turn({ action: 'start', lang: 'hi' });
    await turn({ sessionId: st.sessionId, lang: 'hi', text: 'Riya', confidence: 1 });
    const out = await turn({ sessionId: st.sessionId, lang: 'hi', text: 'digestive system kaise kaam karta hai', confidence: 0.95 });
    expect(out.show.visual.kind).toBe('custom');
    expect(c.n).toBe(2); // the lesson + the drawing, started by the server
    const res = await visualRoute.POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea, title: out.show.title, explain: out.say, lang: 'hi' }) }));
    expect(res.status).toBe(200);
    expect(c.n).toBe(2); // no second drawing
  });
});

describe('the browser waits for a pending drawing', () => {
  test('visual() polls until the drawing is ready', async () => {
    const seq = [
      new Response(JSON.stringify({ status: 'pending', id: 'j1' }), { status: 202 }),
      new Response(JSON.stringify({ status: 'pending', id: 'j1' }), { status: 202 }),
      new Response(JSON.stringify({ html: SNIPPET, provider: 'anthropic' }), { status: 200 }),
    ];
    const f = vi.fn(async () => seq.shift() as Response);
    vi.stubGlobal('fetch', f);
    const api = await import('@/lib/client/api');
    const html = await api.visual({ idea: 'x', title: 'T', explain: 'e', lang: 'hi' }, { keys: {}, choice: {}, remember: false }, { pollMs: 5 });
    expect(html).toBe(SNIPPET);
    expect(String((f.mock.calls[1] as unknown as [string])[0])).toContain('/api/visual?id=j1');
  });
  test('gives up after the time limit', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ status: 'pending', id: 'j2' }), { status: 202 })));
    const api = await import('@/lib/client/api');
    expect(await api.visual({ idea: 'x', lang: 'hi' }, { keys: {}, choice: {}, remember: false }, { pollMs: 5, maxMs: 40 })).toBeNull();
  });
});

test('a long instruction (over 400 characters) is still one shared drawing for the lesson and the browser', async () => {
  const { vi } = await import('vitest');
  vi.stubEnv('VISUAL_WAIT_MS', '2000');
  const c = { n: 0 };
  vi.stubGlobal('fetch', vi.fn(async () => { c.n += 1; await new Promise((r) => setTimeout(r, 30)); return new Response(JSON.stringify({ content: [{ type: 'text', text: SNIPPET }], stop_reason: 'end_turn' }), { status: 200 }); }));
  const { visualJob } = await import('@/lib/server/visual-jobs');
  const { POST } = await import('@/app/api/visual/route');
  const idea = 'L'.repeat(380) + ' plant sun water roots leaves bubbles slider ' + Math.random();
  visualJob(new Headers(H), idea, { title: 'Photosynthesis' }, 'hi'); // the lesson's early start (full text)
  const res = await POST(new Request('http://x/api/visual', { method: 'POST', headers: H, body: JSON.stringify({ idea, title: 'Photosynthesis', lang: 'hi' }) }));
  expect(res.status).toBe(200);
  expect(c.n).toBe(1);
});
