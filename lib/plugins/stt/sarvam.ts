// Sarvam's speech-to-text is built for Indian languages and code-mixed speech.
import { call } from '../http';
import type { STTPlugin } from '../types';
import { audioForm, result } from './form';

export const sarvamStt: STTPlugin = {
  id: 'sarvam',
  label: 'Sarvam',
  kind: 'stt',
  envKey: 'SARVAM_API_KEY',
  modelEnv: 'SARVAM_STT_MODEL',
  defaultModel: 'saaras:v3',
  async transcribe(audio, mime, lang, ctx) {
    const model = ctx.model || this.defaultModel;
    const res = await call('sarvam', 'https://api.sarvam.ai/speech-to-text', {
      method: 'POST',
      headers: { 'api-subscription-key': ctx.key },
      body: audioForm(audio, mime, { model, mode: model.startsWith('saaras') ? 'transcribe' : undefined, language_code: `${lang}-IN` }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { transcript?: string };
    return result(data.transcript, 0.85);
  },
};
