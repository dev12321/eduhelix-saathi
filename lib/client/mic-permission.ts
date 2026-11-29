// Asks for the microphone once, on the child's first tap, before Saathi says
// anything. One prompt at a time: Android Chrome refuses to show a permission
// prompt while another prompt (or any app drawing over the screen) is showing.
export type MicPermission = 'granted' | 'denied' | 'no-mic' | 'unsupported';

export async function requestMicOnce(): Promise<MicPermission> {
  const md = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined;
  if (!md?.getUserMedia) return 'unsupported';
  try {
    const stream = await md.getUserMedia({ audio: { noiseSuppression: true, echoCancellation: true, autoGainControl: true } });
    stream.getTracks().forEach((t) => t.stop()); // just the permission for now; listening opens it again
    return 'granted';
  } catch (err) {
    const name = (err as { name?: string }).name;
    if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'no-mic';
    return 'denied';
  }
}
