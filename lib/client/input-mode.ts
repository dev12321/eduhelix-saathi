// Which way to listen: the server speech plugin, the browser's own recogniser,
// or (when neither can work) the type box.
export type InputMode = 'server' | 'browser' | 'type';

export function chooseInputMode(o: { hasWebSpeech: boolean; hasMediaRecorder: boolean; serverStt: boolean; sttFailed: boolean }): InputMode {
  if (o.serverStt && !o.sttFailed && o.hasMediaRecorder) return 'server';
  if (o.hasWebSpeech) return 'browser';
  return 'type';
}
