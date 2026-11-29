import { call } from '../http';
import type { STTPlugin } from '../types';
import { audioForm, result } from './form';

const LANG3 = { hi: 'hin', mr: 'mar', ta: 'tam', bn: 'ben', en: 'eng' } as const;

export const elevenlabsStt: STTPlugin = {
  id: 'elevenlabs',
  label: 'ElevenLabs Scribe',
  kind: 'stt',
  envKey: 'ELEVENLABS_API_KEY',
  modelEnv: 'ELEVENLABS_STT_MODEL',
  defaultModel: 'scribe_v2',
  async transcribe(audio, mime, lang, ctx) {
    const res = await call('elevenlabs', 'https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': ctx.key },
      body: audioForm(audio, mime, { model_id: ctx.model || this.defaultModel, language_code: LANG3[lang] || 'hin' }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { text?: string; words?: { type?: string; logprob?: number }[] };
    const probs = (data.words || []).filter((w) => w.type !== 'spacing' && typeof w.logprob === 'number').map((w) => Math.exp(w.logprob as number));
    return result(data.text, probs.length ? probs.reduce((a, b) => a + b, 0) / probs.length : 0.85);
  },
};
