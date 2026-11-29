// Builds the multipart body shared by the speech-to-text plugins.
import type { Transcript } from '../types';

/** File extension for an audio MIME type (providers sniff the format from it). */
export function audioExt(mime: string): string {
  const m = (mime || '').toLowerCase();
  if (m.includes('webm')) return 'webm';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mp4') || m.includes('m4a') || m.includes('aac')) return 'm4a';
  if (m.includes('wav')) return 'wav';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('flac')) return 'flac';
  return 'webm';
}

export function audioForm(audio: Uint8Array, mime: string, fields: Record<string, string | undefined>, fileField = 'file'): FormData {
  const fd = new FormData();
  fd.append(fileField, new Blob([audio as BlobPart], { type: mime || 'audio/webm' }), `speech.${audioExt(mime)}`);
  for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v);
  return fd;
}

/** confidence: a 0-1 score when the provider gives one, null when it gives none. Nothing heard = confidence 0. */
export const result = (text: string | undefined, confidence: number | null): Transcript => {
  const t = (text || '').trim();
  if (!t) return { text: '', confidence: 0 };
  return { text: t, confidence: confidence === null ? null : Math.max(0, Math.min(1, confidence)) };
};
