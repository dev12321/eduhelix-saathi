// Sarvam's speech-to-text is built for Indian languages and code-mixed speech.
import { LANGUAGES } from '@/lib/lang/registry';
import { call } from '../http';
import { KEY_ENV, MODELS, SPEECH_TIMEOUT_MS, envValue } from '../config';
import { ProviderError, type STTPlugin } from '../types';
import { audioForm, result } from './form';

export const sarvamStt: STTPlugin = {
  id: 'sarvam',
  label: 'Sarvam',
  kind: 'stt',
  envKey: KEY_ENV.sarvam,
  modelEnv: MODELS.sarvamStt.env,
  defaultModel: MODELS.sarvamStt.default,
  supports: (lang) => Boolean(LANGUAGES[lang]?.stt.sarvam),
  async transcribe(audio, mime, lang, ctx) {
    const code = LANGUAGES[lang]?.stt.sarvam;
    if (!code) throw new ProviderError('sarvam', 'bad-request', null, `no language code for ${lang}`);
    const model = ctx.model || this.defaultModel;
    // Saaras models take a mode. "transcribe" is the documented default; SARVAM_STT_MODE
    // can switch it (e.g. to a code-mixed mode for Hinglish) once verified against Sarvam's docs.
    const mode = model.startsWith('saaras') ? envValue(process.env, 'SARVAM_STT_MODE') || 'transcribe' : undefined;
    const res = await call('sarvam', 'https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: { 'api-subscription-key': ctx.key },
      body: audioForm(audio, mime, { model, mode, language_code: code }),
    }, ctx, SPEECH_TIMEOUT_MS);
    const data = (await res.json()) as { transcript?: string };
    return result(data.transcript, null); // Sarvam gives no confidence score
  },
};
