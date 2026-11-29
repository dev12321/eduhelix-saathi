import { afterEach, expect, test, vi } from 'vitest';
import { requestMicOnce } from '@/lib/client/mic-permission';

afterEach(() => vi.unstubAllGlobals());

const stubMedia = (impl: () => Promise<unknown>) => {
  const getUserMedia = vi.fn(impl);
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia } });
  return getUserMedia;
};

test('granted: asks exactly once, releases the mic straight away', async () => {
  const stop = vi.fn();
  const gum = stubMedia(async () => ({ getTracks: () => [{ stop }, { stop }] }));
  expect(await requestMicOnce()).toBe('granted');
  expect(gum).toHaveBeenCalledTimes(1);
  expect(stop).toHaveBeenCalledTimes(2);
});

test('blocked by the user, the browser or a screen overlay → denied', async () => {
  stubMedia(async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); });
  expect(await requestMicOnce()).toBe('denied');
});

test('no microphone at all → no-mic', async () => {
  stubMedia(async () => { throw Object.assign(new Error('x'), { name: 'NotFoundError' }); });
  expect(await requestMicOnce()).toBe('no-mic');
});

test('no mediaDevices (insecure page, old browser) → unsupported', async () => {
  vi.stubGlobal('navigator', {});
  expect(await requestMicOnce()).toBe('unsupported');
});
