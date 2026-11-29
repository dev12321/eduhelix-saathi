import { LANGUAGES } from '@/lib/lang/registry';
import { call } from '../http';
import { KEY_ENV, MODELS, SPEECH_TIMEOUT_MS } from '../config';
import { ProviderError, type STTPlugin } from '../types';
import { audioForm, result } from './form';

export const elevenlabsStt: STTPlugin = {
  id: 'elevenlabs',
  label: 'ElevenLabs Scribe',
  kind: 'stt',
  envKey: KEY_ENV.elevenlabs,
  modelEnv: MODELS.elevenlabsStt.env,
  defaultModel: MODELS.elevenlabsStt.default,
  supports: (lang) => Boolean(LANGUAGES[lang]?.stt.elevenlabs),
  async transcribe(audio, mime, lang, ctx) {
    const code = LANGUAGES[lang]?.stt.elevenlabs;
    if (!code) throw new ProviderError('elevenlabs', 'bad-request', null, `no language code for ${lang}`);
    const res = await call('elevenlabs', 'https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: { 'xi-api-key': ctx.key },
      body: audioForm(audio, mime, { model_id: ctx.model || this.defaultModel, language_code: code }),
    }, ctx, SPEECH_TIMEOUT_MS);
    const data = (await res.json()) as { text?: string; words?: { type?: string; logprob?: number }[] };
    // Scribe gives a log-probability per word: their mean probability is the confidence.
    const probs = (data.words || []).filter((w) => w.type !== 'spacing' && typeof w.logprob === 'number').map((w) => Math.exp(w.logprob as number));
    return result(data.text, probs.length ? probs.reduce((a, b) => a + b, 0) / probs.length : null);
  },
};
