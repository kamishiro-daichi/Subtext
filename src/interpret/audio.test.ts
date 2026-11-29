import { expect, it } from 'vitest';
import { downsample, encodeWav } from './audio';

it('writes a 16-bit mono WAV header that matches the samples', () => {
  const wav = encodeWav(new Float32Array([0, 1, -1, 0.5]), 16_000);
  const view = new DataView(wav.buffer);
  expect(String.fromCharCode(...wav.subarray(0, 4))).toBe('RIFF');
  expect(view.getUint32(24, true)).toBe(16_000);
  expect(view.getUint16(22, true)).toBe(1);
  expect(view.getUint32(40, true)).toBe(8);
  expect(wav.length).toBe(52);
  expect(view.getInt16(46, true)).toBe(0x7fff);
  expect(view.getInt16(48, true)).toBe(-0x8000);
});

it('downsamples to about a third from 48 kHz and leaves lower rates alone', () => {
  expect(downsample(new Float32Array(480), 48_000, 16_000)).toHaveLength(160);
  const low = new Float32Array(10);
  expect(downsample(low, 8_000, 16_000)).toBe(low);
});
