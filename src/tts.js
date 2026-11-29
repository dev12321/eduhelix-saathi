// Optional natural voice through ElevenLabs (model eleven_v4). Without
// ELEVENLABS_API_KEY and ELEVENLABS_VOICE_ID the browser's own speech voice is used.
// Audio tags such as [cheerful] steer the delivery; the browser path strips them.

const MOOD_TAGS = {
  cheerful: '[cheerful]', warm: '[warmly]', calm: '[calmly]', excited: '[excited]',
  encouraging: '[encouragingly]', playful: '[playfully]',
};
// Calmer moods get higher stability; excited lines get more expressive settings.
const MOOD_SETTINGS = {
  calm: { stability: 0.6, similarity_boost: 0.8, style: 0.2 },
  warm: { stability: 0.5, similarity_boost: 0.8, style: 0.35 },
  cheerful: { stability: 0.4, similarity_boost: 0.8, style: 0.5 },
  encouraging: { stability: 0.45, similarity_boost: 0.8, style: 0.45 },
  excited: { stability: 0.3, similarity_boost: 0.8, style: 0.65 },
  playful: { stability: 0.35, similarity_boost: 0.8, style: 0.6 },
};

const cache = new Map(); // text -> Buffer, small LRU so repeated lines cost nothing
const CACHE_MAX = 200;

function available() {
  return Boolean(process.env.ELEVENLABS_API_KEY && process.env.ELEVENLABS_VOICE_ID);
}

async function synthesize(text, mood = 'warm') {
  if (!available()) return null;
  const clean = String(text).slice(0, 800);
  const key = mood + '|' + clean;
  if (cache.has(key)) return cache.get(key);
  const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${encodeURIComponent(process.env.ELEVENLABS_VOICE_ID)}?output_format=mp3_44100_64`, {
    method: 'POST',
    headers: { 'xi-api-key': process.env.ELEVENLABS_API_KEY, 'content-type': 'application/json', accept: 'audio/mpeg' },
    body: JSON.stringify({
      text: `${MOOD_TAGS[mood] || MOOD_TAGS.warm} ${clean}`,
      model_id: 'eleven_v4',
      voice_settings: MOOD_SETTINGS[mood] || MOOD_SETTINGS.warm,
    }),
  });
  if (!res.ok) {
    console.warn('[tts] HTTP', res.status);
    return null;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  cache.set(key, buf);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return buf;
}

module.exports = { available, synthesize };
