import { afterEach, describe, expect, test, vi } from 'vitest';
import { parseVisual } from '@/lib/engine/visuals';
import { parseVisualHtml, visualSystemPrompt } from '@/lib/plugins/llm/prompt';
import { anthropic } from '@/lib/plugins/llm/anthropic';
import { openai } from '@/lib/plugins/llm/openai';
import { gemini } from '@/lib/plugins/llm/gemini';
import { POST as visualPOST } from '@/app/api/visual/route';
import { buildSandboxDoc, diagramHeight, DIAGRAM_HEIGHT_MSG } from '@/lib/client/sandbox';

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

const SNIPPET = '<svg viewBox="0 0 200 100"><circle id="c" cx="50" cy="50" r="20"/></svg><input type="range" id="r"><script>r.oninput=()=>c.setAttribute("cx",r.value)</script>';

describe('custom visual spec', () => {
  test('custom kind keeps a short idea', () => {
    expect(parseVisual({ kind: 'custom', idea: 'magnet pulling iron filings with a distance slider' })).toEqual({ kind: 'custom', idea: 'magnet pulling iron filings with a distance slider' });
    // The instruction may be longer now (it is never shown); the child sees a separate short caption.
    expect((parseVisual({ kind: 'custom', idea: 'x'.repeat(500) }) as { idea: string }).idea.length).toBeLessThanOrEqual(400);
    expect(parseVisual({ kind: 'custom', idea: '' })).toBeNull();
  });
});

describe('parseVisualHtml: self-contained, offline, small', () => {
  test('accepts a snippet, with or without code fences', () => {
    expect(parseVisualHtml(SNIPPET)).toBe(SNIPPET);
    expect(parseVisualHtml('Here:\n```html\n' + SNIPPET + '\n```\nDone')).toBe(SNIPPET);
  });
  test.each([
    ['external URL', '<img src="https://evil.example/x.png">'],
    ['fetch', '<script>fetch("/api/report")</script><svg></svg>'],
    ['iframe', '<iframe src="x"></iframe>'],
    ['parent access', '<script>window.parent.postMessage(1,"*")</script><svg></svg>'],
    ['storage', '<script>localStorage.x=1</script><svg></svg>'],
    ['cookie', '<script>document.cookie</script><svg></svg>'],
    ['too large', '<svg>' + 'a'.repeat(41000) + '</svg>'],
    ['no markup', 'just words'],
  ])('rejects %s', (_n, html) => expect(parseVisualHtml(html)).toBeNull());
  test('the prompt asks for no external resources and gives the idea', () => {
    const p = visualSystemPrompt('hi');
    expect(p).toMatch(/no external/i);
    expect(p).toMatch(/svg/i);
  });
});

const wrap: Record<string, (t: string) => unknown> = {
  anthropic: (text) => ({ content: [{ type: 'text', text }] }),
  openai: (text) => ({ choices: [{ message: { content: text } }] }),
  gemini: (text) => ({ candidates: [{ content: { parts: [{ text }] } }] }),
};
describe.each([['anthropic', anthropic], ['openai', openai], ['gemini', gemini]] as const)('%s makeVisual', (id, plugin) => {
  test('returns the validated snippet', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(wrap[id](SNIPPET)), { status: 200 })));
    expect(await plugin.makeVisual('magnet idea', { title: 'Magnet', explain: 'e' }, 'hi', { key: 'k' })).toBe(SNIPPET);
  });
});

describe('/api/visual', () => {
  const post = (body: unknown, h: Record<string, string> = {}) =>
    visualPOST(new Request('http://x/api/visual', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }));
  test('no AI key → 503', async () => {
    for (const k of ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']) vi.stubEnv(k, '');
    expect((await post({ idea: 'magnet', title: 'Magnet' })).status).toBe(503);
  });
  test('missing idea → 400', async () => {
    expect((await post({ title: 'x' }, { 'x-saathi-key-anthropic': 'k' })).status).toBe(400);
  });
  test('returns html from the AI plugin, and a bad snippet → 502', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(wrap.anthropic(SNIPPET)), { status: 200 })));
    const ok = await post({ idea: 'magnet slider', title: 'Magnet', explain: 'e', lang: 'hi' }, { 'x-saathi-key-anthropic': 'k' });
    expect(ok.status).toBe(200);
    expect((await ok.json()).html).toBe(SNIPPET);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(wrap.anthropic('<script>fetch("x")</script><svg/>')), { status: 200 })));
    expect((await post({ idea: 'another idea', title: 'Magnet' }, { 'x-saathi-key-anthropic': 'k' })).status).toBe(502);
  });
});

describe('sandbox document', () => {
  test('locks the iframe down with a CSP that blocks all network access', () => {
    const doc = buildSandboxDoc(SNIPPET, { ink: '#1F3C88', paper: '#fff', accent: '#F2A516' });
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("connect-src 'none'");
    expect(doc).toContain(SNIPPET);
    expect(doc).toContain('#1F3C88');
  });
  test('reports its content height to the parent so the frame can fit the drawing', () => {
    const doc = buildSandboxDoc(SNIPPET, { ink: '#1F3C88', paper: '#fff', accent: '#F2A516' });
    expect(doc).toContain('postMessage');
    expect(doc).toContain(DIAGRAM_HEIGHT_MSG);
  });
  test('only a well-formed height message is accepted, clamped to a sane range', () => {
    expect(diagramHeight({ type: DIAGRAM_HEIGHT_MSG, height: 420.4 })).toBe(420);
    expect(diagramHeight({ type: DIAGRAM_HEIGHT_MSG, height: 99999 })).toBe(1400);
    expect(diagramHeight({ type: DIAGRAM_HEIGHT_MSG, height: 10 })).toBe(160);
    expect(diagramHeight({ type: DIAGRAM_HEIGHT_MSG, height: '500' })).toBeNull();
    expect(diagramHeight({ type: DIAGRAM_HEIGHT_MSG, height: Number.NaN })).toBeNull();
    expect(diagramHeight({ type: 'other', height: 300 })).toBeNull();
    expect(diagramHeight('height:300')).toBeNull();
  });
  test('a bad font value cannot break out of the style block', () => {
    const doc = buildSandboxDoc('', { ink: '#000', paper: '#fff', accent: '#f00', font: '"x"}</style><script>alert(1)</script>' });
    expect(doc).not.toContain('alert(1)');
  });
});

describe('parseVisualHtml does not reject normal SVG and JS', () => {
  test('the SVG namespace and ordinary .top/.parentNode code are fine', () => {
    const ok = '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 10 10"><rect id="a"/></svg><script>// move the nail.x closer\nconst r=a.getBoundingClientRect(); const y=r.top+5; a.parentNode.appendChild(a);</script>';
    expect(parseVisualHtml(ok)).toBe(ok);
  });
  test('ordinary JS comments that look like host names are fine', () => {
    const ok = '<svg viewBox="0 0 1 1"></svg><script>//slider.value sets the gap\nconst s=1; //nail.x moves\n/* see figure.png */ navigator.vibrate&&0;</script>';
    expect(parseVisualHtml(ok)).toBe(ok);
  });
  test.each([
    ['protocol-relative src', '<svg><image href="//evil.example/x.png"/></svg>'],
    ['self-navigation', '<svg></svg><script>location.href="x"</script>'],
    ['window.open', '<svg></svg><script>window.open("x")</script>'],
    ['sendBeacon', '<svg></svg><script>navigator.sendBeacon("x")</script>'],
  ])('still rejects %s', (_n, html) => expect(parseVisualHtml(html)).toBeNull());
  test('a real external URL is still rejected, even next to the namespace', () => {
    expect(parseVisualHtml('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example/x.png"/></svg>')).toBeNull();
    expect(parseVisualHtml('<svg></svg><script>top.location="x"</script>')).toBeNull();
  });
});

describe('simulations in dark mode', () => {
  test('are always drawn on light paper (the AI uses fixed light colours)', () => {
    const doc = buildSandboxDoc('<svg></svg>');
    expect(doc).toContain('--paper: #FFFFFF');
    expect(doc).toContain('--ink: #1F3C88');
    expect(doc).toContain('color-scheme: light;');
    expect(doc).not.toContain('light dark');
  });
});
