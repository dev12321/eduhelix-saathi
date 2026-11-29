// Optional AI tutor for doubts outside the offline lesson bank.
// Uses the Anthropic Messages API when ANTHROPIC_API_KEY is set; otherwise the
// app keeps working with offline lessons and the UI shows "AI key not set".
// It returns a lesson in the same shape as src/knowledge.js, so the confirm,
// quiz, retry and recap flow is identical for AI and offline lessons.

const API_URL = 'https://api.anthropic.com/v1/messages';
const LANG_NAMES = { hi: 'Hinglish (Hindi written in Roman script, English technical terms kept)', mr: 'Marathi in Roman script mixed with English terms', ta: 'Tamil in Roman script mixed with English terms', bn: 'Bengali in Roman script mixed with English terms', en: 'simple Indian English' };

const SYSTEM = `You are Saathi, a patient older-sibling tutor for Class 6-8 students in small-town India.
A child asked a doubt by voice. Reply ONLY with one JSON object, no prose, in this shape:
{"title": short topic name in English, "titleHi": topic name in Hindi (Devanagari), "subject": "Maths" or "Science" or "Other",
 "emoji": one emoji for the everyday example, "restated": the doubt restated in a few words in the child's language,
 "explain": at most 3 short spoken sentences with ONE everyday Indian example (roti, cricket, bus fare, mela, kirana shop),
 "explainAlt": a different explanation with a different everyday example, at most 3 sentences,
 "questions": [3 tiny questions from easy to harder, each {"q": question, "answer": ANSWER, "say": the answer in words, "hint": one-sentence hint}],
 "next": what to practise next, a few words}
ANSWER is one of: {"kind":"number","value":N} | {"kind":"yesno","value":true|false} | {"kind":"words","accept":[accepted words in Roman AND Devanagari spellings],"reject":[wrong-option words]}.
Every question must be answerable aloud in one or two words. Write everything for text-to-speech: no markdown, no symbols, numbers as digits.
Stay with school topics. If the doubt is not a school topic or is unsafe, return {"offTopic": true}.
Language for all spoken fields: LANGUAGE.`;

function available() {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

function validLesson(x) {
  return x && typeof x.title === 'string' && typeof x.explain === 'string' && typeof x.explainAlt === 'string'
    && Array.isArray(x.questions) && x.questions.length >= 1
    && x.questions.every((q) => q && typeof q.q === 'string' && q.answer && typeof q.answer.kind === 'string');
}

async function makeLesson(doubt, lang = 'hi') {
  if (!available()) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: process.env.CLAUDE_MODEL || 'claude-sonnet-5-5',
        max_tokens: 1500,
        system: SYSTEM.replace('LANGUAGE', LANG_NAMES[lang] || LANG_NAMES.hi),
        messages: [{ role: 'user', content: `The child said: "${String(doubt).slice(0, 500)}"` }],
      }),
    });
    if (!res.ok) {
      console.warn('[llm] HTTP', res.status);
      return null;
    }
    const data = await res.json();
    const text = (data.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
    const lesson = JSON.parse(json);
    if (lesson.offTopic || !validLesson(lesson)) return null;
    lesson.id = 'ai-' + Date.now().toString(36);
    lesson.source = 'ai';
    lesson.questions = lesson.questions.slice(0, 3);
    return lesson;
  } catch (err) {
    console.warn('[llm] failed:', err.name === 'AbortError' ? 'timeout' : err.message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { available, makeLesson };
