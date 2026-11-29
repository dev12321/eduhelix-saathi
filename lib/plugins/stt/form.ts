// Builds the multipart body shared by the speech-to-text plugins.
export function audioForm(audio: Uint8Array, mime: string, fields: Record<string, string | undefined>, fileField = 'file'): FormData {
  const fd = new FormData();
  const ext = mime.includes('ogg') ? 'ogg' : mime.includes('mp4') || mime.includes('aac') ? 'm4a' : mime.includes('wav') ? 'wav' : mime.includes('mpeg') || mime.includes('mp3') ? 'mp3' : 'webm';
  fd.append(fileField, new Blob([audio as BlobPart], { type: mime || 'audio/webm' }), `speech.${ext}`);
  for (const [k, v] of Object.entries(fields)) if (v) fd.append(k, v);
  return fd;
}

export const result = (text: string | undefined, confidence: number) => {
  const t = (text || '').trim();
  return t ? { text: t, confidence: Math.max(0, Math.min(1, confidence)) } : { text: '', confidence: 0 };
};
