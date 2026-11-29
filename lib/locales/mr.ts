// PLACEHOLDER: replaced by the real mr locale. Until then it copies Hinglish so the app builds.
import type { Locale } from './types';
import { hi } from './hi';

export const mr: Locale = { ...hi, code: 'mr' };
/** True while this file is still the placeholder (the contract test skips placeholders). */
export const PLACEHOLDER = true;
