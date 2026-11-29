import { afterEach, expect, test, vi } from 'vitest';

vi.mock('@/lib/client/api', () => ({
  tts: vi.fn(() => new Promise<Blob>((r) => setTimeout(() => r(new Blob([new Uint8Array([1])])), 20))),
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
