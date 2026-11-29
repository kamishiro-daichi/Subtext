/**
 * The sound of another browser tab (a video call) as the thing to listen to, instead of the microphone.
 * Chrome's own picker asks which tab; the user must leave "Also share tab audio" on. Only the sound is kept:
 * the picture track is stopped at once, and the sound goes to on-device recognition and nowhere else
 * (AGENTS rule 20: this source is offered only where recognition runs on the device).
 */
export type TabShare = { track: MediaStreamTrack } | { failed: 'silent' | 'denied' };

type ShareOptions = DisplayMediaStreamOptions & { selfBrowserSurface?: 'exclude'; systemAudio?: 'exclude' };

export function canShareTab(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function';
}

/** Call from a click: the browser shows its picker only in answer to a user's action. */
export async function shareTabAudio(): Promise<TabShare> {
  let stream: MediaStream;
  try {
    // The picker needs a picture request to offer tabs at all. This tab is left out: it has no call to hear.
    const options: ShareOptions = { video: true, audio: true, selfBrowserSurface: 'exclude', systemAudio: 'exclude' };
    stream = await navigator.mediaDevices.getDisplayMedia(options);
  } catch {
    return { failed: 'denied' };
  }
  stream.getVideoTracks().forEach((track) => track.stop());
  const [track] = stream.getAudioTracks();
  return track ? { track } : { failed: 'silent' };
}
