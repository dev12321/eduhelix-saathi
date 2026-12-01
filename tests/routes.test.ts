import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { POST as turnPOST } from '@/app/api/turn/route';
import { GET as statusGET } from '@/app/api/status/route';
import { POST as ttsPOST } from '@/app/api/tts/route';
import { POST as sttPOST } from '@/app/api/stt/route';
import { GET as reportGET } from '@/app/api/report/route';

const KEY_ENV = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ELEVENLABS_API_KEY', 'SARVAM_API_KEY', 'ELEVENLABS_VOICE_ID'];

beforeEach(() => { for (const k of KEY_ENV) vi.stubEnv(k, ''); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function turn(body: Record<string, unknown>, headers: Record<string, string> = {}) {
  const res = await turnPOST(new Request('http://x/api/turn', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }));
  return { status: res.status, text: await res.clone().text(), json: await res.json() };
}

describe('/api/turn', () => {
  test('full happy path to a recap', async () => {
    let r = await turn({ action: 'start' });
    const sessionId = r.json.sessionId;
    expect(r.json.state).toBe('name');
    for (const text of ['Riya', 'fraction kya hota hai', '2 by 4', '3 by 8']) r = await turn({ sessionId, text });
    r = await turn({ sessionId, text: '1 by 2 bada hai' });
    expect(r.json.event).toBe('recap');
    expect(r.json.show.stars).toBe(1);
  });

  test.each([
    ['600-char text', { text: 'a'.repeat(600) }],
    ['emoji only', { text: '🙂🙂🙂' }],
    ['unknown action', { action: 'dance' }],
    ['missing everything', {}],
  ])('%s gives 200 and a new session', async (_n, body) => {
    const r = await turn(body);
    expect(r.status).toBe(200);
    expect(typeof r.json.sessionId).toBe('string');
    expect(typeof r.json.say).toBe('string');
  });

  test('invalid JSON gives 400', async () => {
    const res = await turnPOST(new Request('http://x/api/turn', { method: 'POST', body: '{nope' }));
    expect(res.status).toBe(400);
  });

  test('a rejected BYOK key falls back and never echoes the key', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"error":"invalid x-api-key"}', { status: 401 })));
    const h = { 'x-saathi-key-anthropic': 'bad-key-xyz-123' };
    let r = await turn({ action: 'start' }, h);
    const sessionId = r.json.sessionId;
    await turn({ sessionId, text: 'Kabir' }, h);
    r = await turn({ sessionId, text: 'magnet kaise kaam karta hai' }, h);
    expect(r.status).toBe(200);
    expect(r.json.providers.llm).toEqual({ id: 'anthropic', state: 'rejected' });
    expect(r.text).not.toContain('bad-key-xyz-123');
  });

  test('demo flag marks the session for the report', async () => {
    const r = await turn({ action: 'start', demo: true });
    await turn({ sessionId: r.json.sessionId, text: 'Demochild' });
    const rep = await (await reportGET(new Request('http://x/api/report?all=1'))).json();
    const child = rep.children.find((c: { name: string }) => c.name === 'Demochild');
    expect(child.demo).toBe(true);
  });
});

describe('/api/status', () => {
  test('no keys: offline lessons and browser speech', async () => {
    const s = await (await statusGET(new Request('http://x/api/status'))).json();
    expect(s.capabilities.llm.active).toBe('offline');
    expect(s.capabilities.stt.active).toBe('browser');
    expect(s.capabilities.tts.active).toBe('browser');
    expect(s.topics.length).toBe(6);
  });
  test('reports a BYOK key without echoing it', async () => {
    const res = await statusGET(new Request('http://x/api/status', { headers: { 'x-saathi-key-sarvam': 'sv-secret-1' } }));
    const text = await res.text();
    expect(text).not.toContain('sv-secret-1');
    expect(JSON.parse(text).capabilities.stt.active).toBe('sarvam');
  });
});

describe('/api/tts', () => {
  const post = (h: Record<string, string> = {}) => ttsPOST(new Request('http://x/api/tts', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify({ text: 'Namaste', mood: 'warm', lang: 'hi' }) }));
  test('no key gives 503 key-not-set', async () => {
    const res = await post();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toBe('key-not-set');
  });
  test('rejected key gives 401 key-rejected', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    const res = await post({ 'x-saathi-key-elevenlabs': 'el-bad' });
    expect(res.status).toBe(401);
    expect(await res.text()).not.toContain('el-bad');
  });
  test('success returns audio', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(new Uint8Array([7, 7]), { status: 200 })));
    const res = await post({ 'x-saathi-key-elevenlabs': 'el-ok' });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
  });
});

describe('/api/stt', () => {
  const post = (blob: Blob, h: Record<string, string> = {}) => {
    const fd = new FormData();
    fd.append('audio', blob, 'a.webm');
    fd.append('lang', 'hi');
    return sttPOST(new Request('http://x/api/stt', { method: 'POST', headers: h, body: fd }));
  };
  test('0-byte audio gives 400 empty-audio', async () => {
    const res = await post(new Blob([]), { 'x-saathi-key-sarvam': 'k' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('empty-audio');
  });
  test('over 1 MB gives 400 too-large', async () => {
    const res = await post(new Blob([new Uint8Array(1024 * 1024 + 10)]), { 'x-saathi-key-sarvam': 'k' });
    expect((await res.json()).error).toBe('too-large');
  });
  test('no key gives 503', async () => {
    const res = await post(new Blob([new Uint8Array([1, 2])]));
    expect(res.status).toBe(503);
  });
  test('returns the transcript and provider', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ transcript: 'haan' }), { status: 200 })));
    const res = await post(new Blob([new Uint8Array([1, 2])], { type: 'audio/webm' }), { 'x-saathi-key-sarvam': 'k' });
    // Sarvam gives no confidence score: null, not a made-up 0.85.
    expect(await res.json()).toEqual({ text: 'haan', confidence: null, provider: 'sarvam' });
  });
});
