import type { AudioClip } from '../ai/prompts';
import type { SpeechError, SpeechSession } from '../speech';

/**
 * Microphone clips for the interpreter's audio route (AGENTS rule 20): for browsers that have no speech
 * recognition (Firefox, Brave). It waits for a voice, records until a pause, and hands over one short
 * 16 kHz mono WAV clip per turn. Nothing is stored; the caller sends the clip and drops it.
 */
const RATE = 16_000;
const VOICE_LEVEL = 0.012;
const PAUSE_MS = 900;
const MIN_VOICE_MS = 350;
const MAX_CLIP_MS = 15_000;

export function canRecord(): boolean {
  return typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof (globalThis.AudioContext ?? (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext) === 'function';
}

export function encodeWav(samples: Float32Array, rate: number): Uint8Array {
  const out = new DataView(new ArrayBuffer(44 + samples.length * 2));
  const text = (at: number, value: string) => { for (let i = 0; i < value.length; i++) out.setUint8(at + i, value.charCodeAt(i)); };
  text(0, 'RIFF'); out.setUint32(4, 36 + samples.length * 2, true); text(8, 'WAVE'); text(12, 'fmt ');
  out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 1, true); out.setUint32(24, rate, true);
  out.setUint32(28, rate * 2, true); out.setUint16(32, 2, true); out.setUint16(34, 16, true); text(36, 'data');
  out.setUint32(40, samples.length * 2, true);
  samples.forEach((sample, index) => {
    const clipped = Math.max(-1, Math.min(1, sample));
    out.setInt16(44 + index * 2, clipped < 0 ? clipped * 0x8000 : clipped * 0x7fff, true);
  });
  return new Uint8Array(out.buffer);
}

/** Keeps every `step`-th sample: enough for speech when going from 44.1/48 kHz to about 16 kHz. */
export function downsample(input: Float32Array, from: number, to: number): Float32Array {
  if (from <= to) return input;
  const step = from / to;
  const out = new Float32Array(Math.floor(input.length / step));
  for (let index = 0; index < out.length; index++) out[index] = input[Math.floor(index * step)] ?? 0;
  return out;
}

function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let at = 0; at < bytes.length; at += 0x8000) binary += String.fromCharCode(...bytes.subarray(at, at + 0x8000));
  return btoa(binary);
}

export interface ClipCallbacks {
  /** A voice started (true) or the turn ended (false). */
  onSpeaking(speaking: boolean): void;
  onClip(clip: AudioClip): void;
  onError(error: SpeechError, code?: string): void;
}

export async function startClips(callbacks: ClipCallbacks): Promise<SpeechSession | null> {
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 } });
  } catch (error) {
    const name = error instanceof Error ? error.name : 'getUserMedia';
    callbacks.onError(name === 'NotAllowedError' || name === 'SecurityError' ? 'permission' : 'audio', name);
    return null;
  }
  const Context = globalThis.AudioContext ?? (globalThis as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const context = new Context();
  const input = context.createMediaStreamSource(stream);
  // ScriptProcessor is old but present in every browser this route is for; a worklet would need its own file.
  const tap = context.createScriptProcessor(4096, 1, 1);
  const mute = context.createGain();
  mute.gain.value = 0;
  let chunks: Float32Array[] = [];
  let voiceMs = 0;
  let quietMs = 0;
  let recording = false;
  let before: Float32Array | undefined;
  const flush = () => {
    const heard = voiceMs >= MIN_VOICE_MS;
    const taken = chunks;
    chunks = []; voiceMs = 0; quietMs = 0; recording = false;
    callbacks.onSpeaking(false);
    if (!heard) return;
    const all = new Float32Array(taken.reduce((sum, chunk) => sum + chunk.length, 0));
    let at = 0;
    for (const chunk of taken) { all.set(chunk, at); at += chunk.length; }
    callbacks.onClip({ mimeType: 'audio/wav', data: base64(encodeWav(downsample(all, context.sampleRate, RATE), Math.min(RATE, context.sampleRate))) });
  };
  tap.onaudioprocess = ({ inputBuffer }) => {
    const samples = new Float32Array(inputBuffer.getChannelData(0));
    const ms = samples.length / context.sampleRate * 1000;
    let energy = 0;
    for (const sample of samples) energy += sample * sample;
    const voiced = Math.sqrt(energy / samples.length) > VOICE_LEVEL;
    if (!recording) {
      if (!voiced) { before = samples; return; }
      recording = true;
      callbacks.onSpeaking(true);
      // Keep the block before the voice started so the first syllable is not cut.
      if (before) chunks.push(before);
    }
    chunks.push(samples);
    if (voiced) { voiceMs += ms; quietMs = 0; } else quietMs += ms;
    const length = chunks.length * ms;
    if (quietMs >= PAUSE_MS || length >= MAX_CLIP_MS) flush();
  };
  input.connect(tap);
  tap.connect(mute);
  mute.connect(context.destination);
  void context.resume();
  return {
    stop() {
      tap.onaudioprocess = null;
      input.disconnect(); tap.disconnect(); mute.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
      chunks = [];
    },
  };
}
