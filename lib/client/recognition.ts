// Pure helpers for the browser's SpeechRecognition.

export type ListenErrorKind = 'no-permission' | 'no-mic' | 'language' | 'no-speech' | 'network' | 'unsupported';

type Result = { isFinal: boolean; 0: { transcript: string; confidence: number } };

/**
 * The transcript so far. On Android Chrome each final result repeats the whole
 * phrase, so only the latest final counts; elsewhere finals are joined once.
 * A confidence of 0 (Chrome reports it for good results) means "unknown": null.
 */
export function collectTranscript(results: ArrayLike<Result>, android: boolean): { final: string; text: string; confidence: number | null } {
  const finals: Result[] = [];
  let interim = '';
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.isFinal) finals.push(r); else interim += r[0].transcript;
  }
  const used = android ? finals.slice(-1) : finals;
  const final = used.map((r) => r[0].transcript.trim()).filter(Boolean).join(' ');
  const confs = used.map((r) => r[0].confidence).filter((c) => c > 0);
  const text = [final, interim.trim()].filter(Boolean).join(' ');
  return { final, text, confidence: confs.length ? confs.reduce((a, b) => a + b, 0) / confs.length : null };
}

/** What a recogniser error means for the child; null when it is just our own stop(). */
export function recognitionErrorKind(error: string): ListenErrorKind | null {
  switch (error) {
    case 'not-allowed':
    case 'service-not-allowed': return 'no-permission';
    case 'audio-capture': return 'no-mic';
    case 'language-not-supported': return 'language';
    case 'no-speech': return 'no-speech';
    case 'network': return 'network';
    case 'aborted': return null;
    default: return 'unsupported';
  }
}

/** The turn input for something heard: unknown confidence is left out (the engine treats it as "unknown"). */
export function heardInput(h: { text: string; confidence: number | null | undefined }): { text: string; confidence?: number } {
  return typeof h.confidence === 'number' ? { text: h.text, confidence: h.confidence } : { text: h.text };
}

export const isAndroid =(): boolean => typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');
