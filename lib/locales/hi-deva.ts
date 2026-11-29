// PLACEHOLDER: replaced by the real Hindi (Devanagari) locale. Until then it copies Hinglish so the app builds.
import type { Locale } from './types';
import { hi } from './hi';

export const hiDeva: Locale = { ...hi, code: 'hi-deva' };
/** True while this file is still the placeholder (the contract test skips placeholders). */
export const PLACEHOLDER = true;
