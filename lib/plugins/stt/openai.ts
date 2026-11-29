import { call } from '../http';
import type { STTPlugin } from '../types';
import { audioForm, result } from './form';

export const openaiStt: STTPlugin = {
  id: 'openai',
  label: 'OpenAI',
  kind: 'stt',
  envKey: 'OPENAI_API_KEY',
  modelEnv: 'OPENAI_STT_MODEL',
  defaultModel: 'gpt-4o-transcribe',
  async transcribe(audio, mime, lang, ctx) {
    const res = await call('openai', 'https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { authorization: `Bearer ${ctx.key}` },
      body: audioForm(audio, mime, { model: ctx.model || this.defaultModel, language: lang }),
    }, 20000, ctx.signal);
    if (!res) return null;
    const data = (await res.json()) as { text?: string };
    return result(data.text, 0.85);
  },
};
