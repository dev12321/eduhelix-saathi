import { describe, expect, test } from 'vitest';
import { addEntries, saathiEntries, setInterim, splitReply, THREAD_MAX, wordStates } from '@/lib/client/thread';

describe('the conversation thread', () => {
  test('a reply becomes short bubbles, one per sentence, with the question set apart', () => {
    const parts = splitReply('Bahut accha sawaal! Paudhe dhoop se khana banate hain. Raat ko kya hoga?');
    expect(parts.map((p) => p.text)).toEqual(['Bahut accha sawaal!', 'Paudhe dhoop se khana banate hain.', 'Raat ko kya hoga?']);
    expect(parts.map((p) => p.question)).toEqual([false, false, true]);
  });

  test('a very short sentence joins the next one (no one-word bubbles)', () => {
    expect(splitReply('Haan! Paudhe khana banate hain.').map((p) => p.text)).toEqual(['Haan! Paudhe khana banate hain.']);
  });

  test('Indian sentence ends split too, and "2.5" stays whole', () => {
    expect(splitReply('यह आधा यानी 2.5 है। अब बताओ?').map((p) => p.text)).toEqual(['यह आधा यानी 2.5 है।', 'अब बताओ?']);
  });

  test('each bubble knows where it starts in the spoken line (for the typewriter)', () => {
    const e = saathiEntries('Bahut accha sawaal!  Paudhe dhoop se khana banate hain.', 'hi', 'g1');
    expect(e.map((x) => x.start)).toEqual([0, 20]);
    expect(e.every((x) => x.group === 'g1' && x.who === 'saathi')).toBe(true);
  });

  test('the child speaking shows live, then stays as their line, in order', () => {
    let t = addEntries([], saathiEntries('Tumhara naam kya hai?', 'hi', 'g1'));
    t = setInterim(t, 'mera naa', 'hi');
    t = setInterim(t, 'mera naam Riya', 'hi');
    expect(t.filter((x) => x.interim)).toHaveLength(1);
    t = addEntries(t, [{ id: 'c1', who: 'child', text: 'mera naam Riya hai', lang: 'hi' }]);
    expect(t.map((x) => x.who)).toEqual(['saathi', 'child']);
    expect(t.some((x) => x.interim)).toBe(false);
  });

  test('keeps only the recent conversation', () => {
    let t: ReturnType<typeof addEntries> = [];
    for (let i = 0; i < 30; i++) t = addEntries(t, [{ id: 'c' + i, who: 'child', text: 'x' + i, lang: 'hi' }]);
    expect(t).toHaveLength(THREAD_MAX);
    expect(t.at(-1)?.text).toBe('x29');
  });
});

describe('words light up as they are spoken', () => {
  test('spoken words are done, the current one is marked, the rest are faint', () => {
    // "Paudhe dhoop se" starting at 20 in the full line; 23 characters spoken = inside "Paudhe".
    expect(wordStates('Paudhe dhoop se', 20, 23).map((w) => w.state)).toEqual(['now', 'next', 'next']);
    expect(wordStates('Paudhe dhoop se', 20, 28).map((w) => w.state)).toEqual(['done', 'now', 'next']);
    expect(wordStates('Paudhe dhoop se', 0, 0).map((w) => w.state)).toEqual(['next', 'next', 'next']);
  });
  test('not speaking (or a bubble already spoken): everything is plain', () => {
    expect(wordStates('Paudhe dhoop se', 0, null).every((w) => w.state === 'done')).toBe(true);
    expect(wordStates('Paudhe dhoop se', 0, 99).every((w) => w.state === 'done')).toBe(true);
  });
});
