import { afterEach, expect, test, vi } from 'vitest';

vi.mock('@/lib/client/api', () => ({
  tts: vi.fn((text: string) => new Promise((r) => setTimeout(() => r({ blob: new Blob([new Uint8Array([1])]), text, times: null }), 20))),
}));

afterEach(() => vi.unstubAllGlobals());

test('stop() during a server voice request means that audio never plays', async () => {
  const played: string[] = [];
  class FakeAudio extends EventTarget {
    playbackRate = 1;
    constructor(public src: string) { super(); played.push(src); }
    play() { setTimeout(() => this.dispatchEvent(new Event('ended')), 1); return Promise.resolve(); }
    pause() {}
  }
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const { Speaker } = await import('@/lib/client/speaker');
  const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
  s.serverOn = true;
  const p = s.speak('old line');
  s.stop();
  await p;
  await new Promise((r) => setTimeout(r, 40));
  expect(played).toEqual([]);
});

function fakeSynth(voices: { lang: string; name: string }[], { fireEnd = true } = {}) {
  const spoken: { text: string; lang: string; voice: string | null }[] = [];
  class Utt { voice: { name: string } | null = null; lang = ''; rate = 1; pitch = 1; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(public text: string) {} }
  const listeners: (() => void)[] = [];
  let list: typeof voices = [];
  const synth = {
    getVoices: () => list,
    addEventListener: (_: string, f: () => void) => listeners.push(f),
    removeEventListener: () => {},
    cancel: () => {},
    speak: (u: Utt) => { spoken.push({ text: u.text, lang: u.lang, voice: u.voice?.name ?? null }); if (fireEnd) setTimeout(() => u.onend?.(), 1); },
  };
  vi.stubGlobal('SpeechSynthesisUtterance', Utt);
  vi.stubGlobal('speechSynthesis', synth);
  // Voices arrive late, as on Chrome.
  setTimeout(() => { list = voices; listeners.forEach((f) => f()); }, 5);
  return spoken;
}

test('browser voice: waits for voiceschanged, follows the line language, keeps decimals whole', async () => {
  const spoken = fakeSynth([{ lang: 'hi-IN', name: 'Hindi' }, { lang: 'ta-IN', name: 'Tamil' }]);
  const { Speaker } = await import('@/lib/client/speaker');
  const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
  await s.speak('Aadha 0.5 hai. Theek?', { lang: 'ta' });
  expect(spoken).toEqual([
    { text: 'Aadha 0.5 hai.', lang: 'ta-IN', voice: 'Tamil' },
    { text: 'Theek?', lang: 'ta-IN', voice: 'Tamil' },
  ]);
});

test('browser voice: no voice for the script → no Hindi voice, but u.lang is that language', async () => {
  const spoken = fakeSynth([{ lang: 'hi-IN', name: 'Hindi' }]);
  const { Speaker } = await import('@/lib/client/speaker');
  const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
  await s.speak('வணக்கம்', { lang: 'ta' });
  expect(spoken).toEqual([{ text: 'வணக்கம்', lang: 'ta-IN', voice: null }]);
});

test('browser voice: an utterance whose onend never fires does not stick the loop', async () => {
  vi.useFakeTimers();
  try {
    const spoken = fakeSynth([{ lang: 'hi-IN', name: 'Hindi' }], { fireEnd: false });
    const { Speaker } = await import('@/lib/client/speaker');
    const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
    let done = false;
    const p = s.speak('Ek. Do.').then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(30000);
    await p;
    expect(done).toBe(true);
    expect(spoken.map((x) => x.text)).toEqual(['Ek.', 'Do.']);
  } finally {
    vi.useRealTimers();
  }
});

test('a newer speak() supersedes an older one still fetching', async () => {
  const played: string[] = [];
  class FakeAudio extends EventTarget {
    playbackRate = 1;
    constructor(public src: string) { super(); played.push(src); }
    play() { setTimeout(() => this.dispatchEvent(new Event('ended')), 1); return Promise.resolve(); }
    pause() {}
  }
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const { Speaker } = await import('@/lib/client/speaker');
  const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
  s.serverOn = true;
  const a = s.speak('old');
  const b = s.speak('new');
  await Promise.all([a, b]);
  expect(played.length).toBe(1);
});

test('the typewriter reaches the end of the line when the server voice finishes', async () => {
  class FakeAudio extends EventTarget {
    playbackRate = 1; currentTime = 0; duration = 1;
    constructor(public src: string) { super(); }
    play() { setTimeout(() => this.dispatchEvent(new Event('ended')), 1); return Promise.resolve(); }
    pause() {}
  }
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} }));
  const { Speaker } = await import('@/lib/client/speaker');
  const s = new Speaker(() => ({ settings: { keys: {}, choice: {}, remember: false }, lang: 'hi' }), () => {}, () => {});
  s.serverOn = true;
  const seen: number[] = [];
  await s.speak('Hello  there', { onProgress: (n) => seen.push(n) });
  expect(seen.at(-1)).toBe('Hello there'.length);
});
