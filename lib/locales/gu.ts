// PLACEHOLDER: replaced by the real gu locale. Until then it copies Hinglish so the app builds.
import type { Locale } from './types';
import { hi } from './hi';

export const gu: Locale = { ...hi, code: 'gu' };
/** True while this file is still the placeholder (the contract test skips placeholders). */
export const PLACEHOLDER = true;
