// PLACEHOLDER: replaced by the real kn locale. Until then it copies Hinglish so the app builds.
import type { Locale } from './types';
import { hi } from './hi';

export const kn: Locale = { ...hi, code: 'kn' };
/** True while this file is still the placeholder (the contract test skips placeholders). */
export const PLACEHOLDER = true;
