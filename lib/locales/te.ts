// PLACEHOLDER: replaced by the real te locale. Until then it copies Hinglish so the app builds.
import type { Locale } from './types';
import { hi } from './hi';

export const te: Locale = { ...hi, code: 'te' };
/** True while this file is still the placeholder (the contract test skips placeholders). */
export const PLACEHOLDER = true;
