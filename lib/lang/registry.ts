// The one place that knows which languages Saathi supports and how each one is
// named for every system: the UI, the browser's speech APIs, each speech
// provider, the LLM prompt and the font. Add a language here plus one locale
// file in lib/locales/, and every layer picks it up.

export const LANG_CODES = ['hi', 'hi-deva', 'en', 'mr', 'bn', 'ta', 'te', 'kn', 'gu'] as const;
export type LangCode = (typeof LANG_CODES)[number];

export type Script = 'Latn' | 'Deva' | 'Beng' | 'Taml' | 'Telu' | 'Knda' | 'Gujr';

export interface LanguageSpec {
  code: LangCode;
  /** Name in its own script, for the language picker. */
  label: string;
  englishName: string;
  /** <html lang> value. */
  htmlLang: string;
  /** BCP-47 tag for the browser's SpeechRecognition and speechSynthesis. */
  bcp47: string;
  /** Script Saathi writes and speaks this language in. */
  script: Script;
  /** Scripts a spoken answer may come back in from speech recognition (native + Roman). */
  answerScripts: Script[];
  /** CSS font family (a Baloo 2 sister family that covers the script). */
  font: string;
  /** Language codes per speech-to-text provider. A missing entry means "not supported": the plugin is skipped. */
  stt: { elevenlabs?: string; sarvam?: string; openai?: string };
  /** Language codes per text-to-speech provider. */
  tts: { elevenlabs?: string };
  /** How the LLM should write lessons in this language. */
  prompt: { name: string; style: string };
  /**
   * 'sarvam': the AI tutor writes in English and Sarvam Translate turns it into this
   * language (much better than an LLM writing it directly). Needs a Sarvam key;
   * without one the LLM writes in the language itself.
   */
  translateVia?: 'sarvam';
}

const nativeStyle = (name: string) =>
  `${name} in its own script, simple spoken words a Class 6-8 child uses, with English technical terms (fraction, friction, photosynthesis) kept in English`;

export const LANGUAGES: Record<LangCode, LanguageSpec> = {
  hi: {
    code: 'hi', label: 'Hinglish (हिंदी + English)', englishName: 'Hinglish', htmlLang: 'hi-Latn', bcp47: 'hi-IN',
    script: 'Latn', answerScripts: ['Latn', 'Deva'], font: '"Baloo 2"',
    stt: { elevenlabs: 'hin', sarvam: 'hi-IN', openai: 'hi' }, tts: { elevenlabs: 'hi' },
    prompt: { name: 'Hinglish', style: 'Hinglish: Hindi written in Roman script, mixed with English technical terms, the way Indian children chat' },
  },
  'hi-deva': {
    code: 'hi-deva', label: 'हिंदी', englishName: 'Hindi', htmlLang: 'hi', bcp47: 'hi-IN',
    script: 'Deva', answerScripts: ['Deva', 'Latn'], font: '"Baloo 2"',
    stt: { elevenlabs: 'hin', sarvam: 'hi-IN', openai: 'hi' }, tts: { elevenlabs: 'hi' },
    prompt: { name: 'Hindi', style: 'simple spoken Hindi written in Devanagari (not Hinglish, not Roman script), everyday words a Class 6-8 child uses; use the Hindi school term and, where children also say the English term, write it in Devanagari too (भिन्न / फ्रैक्शन)' },
  },
  en: {
    code: 'en', label: 'English', englishName: 'English', htmlLang: 'en-IN', bcp47: 'en-IN',
    script: 'Latn', answerScripts: ['Latn'], font: '"Baloo 2"',
    stt: { elevenlabs: 'eng', sarvam: 'en-IN', openai: 'en' }, tts: { elevenlabs: 'en' },
    prompt: { name: 'English', style: 'simple Indian English for a Class 6-8 child' },
  },
  mr: {
    code: 'mr', label: 'मराठी', englishName: 'Marathi', htmlLang: 'mr', bcp47: 'mr-IN',
    script: 'Deva', answerScripts: ['Deva', 'Latn'], font: '"Baloo 2"',
    stt: { elevenlabs: 'mar', sarvam: 'mr-IN', openai: 'mr' }, tts: { elevenlabs: 'mr' },
    prompt: { name: 'Marathi', style: nativeStyle('Marathi') },
    translateVia: 'sarvam',
  },
  bn: {
    code: 'bn', label: 'বাংলা', englishName: 'Bengali', htmlLang: 'bn', bcp47: 'bn-IN',
    script: 'Beng', answerScripts: ['Beng', 'Latn'], font: '"Baloo Da 2"',
    stt: { elevenlabs: 'ben', sarvam: 'bn-IN', openai: 'bn' }, tts: { elevenlabs: 'bn' },
    prompt: { name: 'Bengali', style: nativeStyle('Bengali') },
    translateVia: 'sarvam',
  },
  ta: {
    code: 'ta', label: 'தமிழ்', englishName: 'Tamil', htmlLang: 'ta', bcp47: 'ta-IN',
    script: 'Taml', answerScripts: ['Taml', 'Latn'], font: '"Baloo Thambi 2"',
    stt: { elevenlabs: 'tam', sarvam: 'ta-IN', openai: 'ta' }, tts: { elevenlabs: 'ta' },
    prompt: { name: 'Tamil', style: nativeStyle('Tamil') },
    translateVia: 'sarvam',
  },
  te: {
    code: 'te', label: 'తెలుగు', englishName: 'Telugu', htmlLang: 'te', bcp47: 'te-IN',
    script: 'Telu', answerScripts: ['Telu', 'Latn'], font: '"Baloo Tammudu 2"',
    stt: { elevenlabs: 'tel', sarvam: 'te-IN', openai: 'te' }, tts: { elevenlabs: 'te' },
    prompt: { name: 'Telugu', style: nativeStyle('Telugu') },
    translateVia: 'sarvam',
  },
  kn: {
    code: 'kn', label: 'ಕನ್ನಡ', englishName: 'Kannada', htmlLang: 'kn', bcp47: 'kn-IN',
    script: 'Knda', answerScripts: ['Knda', 'Latn'], font: '"Baloo Tamma 2"',
    stt: { elevenlabs: 'kan', sarvam: 'kn-IN', openai: 'kn' }, tts: { elevenlabs: 'kn' },
    prompt: { name: 'Kannada', style: nativeStyle('Kannada') },
    translateVia: 'sarvam',
  },
  gu: {
    code: 'gu', label: 'ગુજરાતી', englishName: 'Gujarati', htmlLang: 'gu', bcp47: 'gu-IN',
    script: 'Gujr', answerScripts: ['Gujr', 'Latn'], font: '"Baloo Bhai 2"',
    stt: { elevenlabs: 'guj', sarvam: 'gu-IN', openai: 'gu' }, tts: { elevenlabs: 'gu' },
    prompt: { name: 'Gujarati', style: nativeStyle('Gujarati') },
    translateVia: 'sarvam',
  },
};

export const DEFAULT_LANG: LangCode = 'hi';
export const isLang = (x: unknown): x is LangCode => typeof x === 'string' && (LANG_CODES as readonly string[]).includes(x);
export const asLang = (x: unknown, fallback: LangCode = DEFAULT_LANG): LangCode => (isLang(x) ? x : fallback);
export const langSpec = (code: LangCode): LanguageSpec => LANGUAGES[code];
