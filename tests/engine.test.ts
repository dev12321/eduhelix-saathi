import { test } from 'vitest';
import assert from 'node:assert/strict';
import * as nlu from '@/lib/engine/nlu';
import * as tutor from '@/lib/engine/tutor';
import { matchDoubt } from '@/lib/engine/matcher';
import { TOPICS } from '@/lib/engine/knowledge';
import type { Session, TurnInput } from '@/lib/engine/types';

const run = async (s: Session, ...inputs: (string | TurnInput)[]) => {
  let out!: Awaited<ReturnType<typeof tutor.turn>>;
  for (const i of inputs) out = await tutor.turn(s, typeof i === 'string' ? { text: i } : i);
  return out;
};

test('numbers and fractions in Hindi, Hinglish and English', () => {
  const q = (t: string) => nlu.extractQuantities(t).map((x) => (x.type === 'fraction' ? `${x.n}/${x.d}` : x.value));
  assert.deepEqual(q('2 बटा 4'), ['2/4']);
  assert.deepEqual(q('do by char'), ['2/4']);
  assert.deepEqual(q('3/8 khaya'), ['3/8']);
  assert.deepEqual(q('do sau ka aadha'), [200, '1/2']);
  assert.deepEqual(q('twenty four'), [24]);
  assert.deepEqual(q('उनचास'), [49]);
  assert.deepEqual(q('mujhe do'), [2].slice(0, 0)); // "do" = give, not 2
});

test('yes / no / dont know', () => {
  assert.equal(nlu.yesNo('हाँ'), true);
  assert.equal(nlu.yesNo('nahi 9 prime nahi hai'), false);
  assert.equal(nlu.yesNo('haan sahi hai'), true);
  assert.equal(nlu.yesNo('pata nahi'), null);
  assert.equal(nlu.isDontKnow('मुझे नहीं पता'), true);
});

test('first name extraction', () => {
  assert.equal(nlu.extractFirstName('mera naam riya hai'), 'Riya');
  assert.equal(nlu.extractFirstName('मेरा नाम अमन है'), 'अमन');
});

test('topic matching: exact, Devanagari, fuzzy and confusable', () => {
  assert.equal((matchDoubt('photosynthesis kya hota hai', TOPICS) as { topic: { id: string } }).topic.id, 'photosynthesis');
  assert.equal((matchDoubt('फ्रैक्शन क्या होता है', TOPICS) as { topic: { id: string } }).topic.id, 'fractions');
  assert.equal((matchDoubt('percentage kaise nikalte hain', TOPICS) as { topic: { id: string } }).topic.id, 'percentage');
  const amb = matchDoubt('ye frection wala concept samjhao', TOPICS, 0.62);
  assert.equal(amb.kind, 'ambiguous');
  assert.deepEqual((amb as { topics: { id: string }[] }).topics.map((t) => t.id).sort(), ['fractions', 'friction']);
  assert.equal(matchDoubt('fraction kya hai', TOPICS, 0.6).kind, 'one'); // an exact word is never turned into a fixed either/or
  assert.equal(matchDoubt('aaj mausam kaisa hai', TOPICS).kind, 'none');
});

test('full happy path: name, doubt, confirm, 3 answers, recap', async () => {
  const s = tutor.newSession({ id: 't1' });
  let out = await run(s, { action: 'start' });
  assert.match(out.say, /naam/);
  out = await run(s, 'mera naam Riya hai');
  assert.equal(s.name, 'Riya');
  out = await run(s, { text: 'फ्रैक्शन क्या होता है?', confidence: 0.7 }); // not sure → check first
  assert.equal(out.state, 'confirm');
  out = await run(s, 'हाँ');
  assert.equal(out.state, 'question');
  assert.match(out.say, /roti/);
  out = await run(s, '2 बटा 4');
  assert.match(out.say, /mushkil/);
  out = await run(s, '3 by 8');
  out = await run(s, '1 by 2 bada hai 1 by 4 se');
  assert.equal(out.event, 'recap');
  assert.equal(s.stars, 1);
  assert.equal(s.lessons[0].correct, 3);
  assert.equal(out.state, 'ask');
});

test('wrong answers: re-explain, then hint, then answer; never "galat"', async () => {
  const s = tutor.newSession({ id: 't2' });
  await run(s, { action: 'start' }, 'Priya', { text: 'percentage kaise nikalte hain', confidence: 0.7 }, 'haan');
  let out = await run(s, '30 percent');
  assert.match(out.say, /Ab thoda mushkil/);
  out = await run(s, '100');
  assert.match(out.say, /Achha try! Ek aur tareeke/);
  out = await run(s, '50');
  assert.match(out.say, /hint/);
  out = await run(s, '20');
  assert.match(out.say, /Jawab hai 10 rupaye/);
  assert.doesNotMatch(out.say, /galat/i);
  out = await run(s, 'pata nahi');
  assert.match(out.say, /Koi baat nahi/);
});

test('noise, then disambiguation cards, then a lesson', async () => {
  const s = tutor.newSession({ id: 't3' });
  await run(s, { action: 'start' }, 'Aman');
  let out = await run(s, { text: 'tion kya', confidence: 0.3 });
  assert.match(out.say, /shor/);
  out = await run(s, { text: 'sir ye frection wala concept samjhao na', confidence: 0.62 });
  assert.equal(out.state, 'disambiguate');
  assert.equal(out.show.cards.length, 3); // two sound-alike topics + "Kuch aur"
  out = await run(s, 'friction');
  assert.equal(s.topic!.id, 'friction');
  out = await run(s, 'kam hota hai');
  assert.match(out.say, /garam/);
});

test('two failed attempts fall back to the picture topic picker', async () => {
  const s = tutor.newSession({ id: 't4' });
  await run(s, { action: 'start' }, 'Kabir');
  await run(s, 'aaj mausam kaisa hai');
  const out = await run(s, 'mere dost ka naam kya hai');
  assert.equal(out.state, 'pick');
  assert.equal(out.show.cards.length, TOPICS.length);
  const lesson = await run(s, { card: 'topic:prime' });
  assert.equal(lesson.state, 'question');
  assert.equal(s.unsure.length, 2);
});

test('repeat and slower voice shortcuts replay the last line', async () => {
  const s = tutor.newSession({ id: 't5' });
  const first = await run(s, { action: 'start' });
  const again = await run(s, 'phir se bolo');
  assert.equal(again.say, first.say);
  const slow = await run(s, 'dheere bolo');
  assert.equal(slow.rate, 0.75);
});

test('every offline question is answerable by its own spoken answer', () => {
  for (const t of TOPICS) {
    for (const q of t.questions) {
      assert.equal(tutor.evaluate(q.answer, q.say), true, `${t.id}: "${q.q}" with "${q.say}"`);
    }
  }
});

test('a doubt asked instead of a name is treated as the doubt, not as a name', async () => {
  const s = tutor.newSession({ id: 't6' });
  await run(s, { action: 'start' });
  const out = await run(s, 'fraction kya hota hai');
  assert.equal(s.name, null);
  assert.equal(out.state, 'question'); // typed and exact: clear, straight in
  assert.match(out.say, /Fraction/);
});

test('an AI lesson restated as a question does not double the question mark', async () => {
  const s = tutor.newSession({ id: 't7' });
  await run(s, { action: 'start' }, 'Kabir');
  const lesson = { id: 'ai-x', title: 'Magnet', explain: 'e', explainAlt: 'a', restated: 'Magnet kaise kaam karta hai?', questions: [{ q: 'q', answer: { kind: 'yesno' as const, value: true }, say: 'haan', hint: 'h' }] };
  const out = await tutor.turn(s, { text: 'magnet kaise kaam karta hai', confidence: 0.6 }, { makeLesson: async () => lesson });
  assert.equal(out.say, 'Aap pooch rahe ho: Magnet kaise kaam karta hai, sahi?');
});

test('fractions said with "by" written in Devanagari (बाय) are understood', () => {
  const q = (t: string) => nlu.extractQuantities(t).map((x) => (x.type === 'fraction' ? `${x.n}/${x.d}` : x.value));
  assert.deepEqual(q('एक बाय चार'), ['1/4']);
  assert.deepEqual(q('3 बाय 8'), ['3/8']);
});

test('any question at the name step is a doubt, even outside the offline topics', async () => {
  for (const q of ['magnet kaise kaam karta hai', 'बारिश क्यों होती है?', 'why is the sky blue']) {
    const s = tutor.newSession({ id: 'n-' + q });
    await run(s, { action: 'start' });
    await run(s, q);
    assert.equal(s.name, null, q);
  }
  const s = tutor.newSession({ id: 'n-ok' });
  await run(s, { action: 'start' });
  await run(s, 'mera naam Anjali hai');
  assert.equal(s.name, 'Anjali');
});
