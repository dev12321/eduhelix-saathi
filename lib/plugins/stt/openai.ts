import { LANGUAGES } from '@/lib/lang/registry';
import { call } from '../http';
import { KEY_ENV, MODELS, SPEECH_TIMEOUT_MS } from '../config';
import { ProviderError, type STTPlugin } from '../types';
import { audioForm, result } from './form';

export const openaiStt: STTPlugin = {
  id: 'openai',
  label: 'OpenAI',
  kind: 'stt',
  envKey: KEY_ENV.openai,
  modelEnv: MODELS.openaiStt.env,
  defaultModel: MODELS.openaiStt.default,
  supports: (lang) => Boolean(LANGUAGES[lang]?.stt.openai),
  async transcribe(audio, mime, lang, ctx) {
    const code = LANGUAGES[lang]?.stt.openai;
    if (!code) throw new ProviderError('openai', 'bad-request', null, `no language code for ${lang}`);
    const res = await call('openai', 'https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${ctx.key}` },
      body: audioForm(audio, mime, { model: ctx.model || this.defaultModel, language: code }),
    }, ctx, SPEECH_TIMEOUT_MS);
    const data = (await res.json()) as { text?: string };
    return result(data.text, null); // no per-word scores in this response
  },
};
