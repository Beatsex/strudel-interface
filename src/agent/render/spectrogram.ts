import { deflateSync } from 'node:zlib';
import { stft, type Pcm } from './analyze';

const F_LO = 40;
const F_HI = 16000;

/** Heat colors from black through purple and orange to white, for 0..1. */
function heat(v: number): [number, number, number] {
  const t = Math.min(1, Math.max(0, v));
  const stops: [number, number, number][] = [[0, 0, 0], [60, 10, 100], [200, 40, 60], [255, 170, 30], [255, 255, 230]];
  const pos = t * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(pos));
  const f = pos - i;
  return [0, 1, 2].map((c) => Math.round(stops[i][c] + (stops[i + 1][c] - stops[i][c]) * f)) as [number, number, number];
}

const crcTable = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf: Uint8Array) => {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

/** Encode 8-bit RGB rows (top row first) as a PNG. */
export function encodePng(width: number, height: number, rgb: Uint8Array): Uint8Array {
  const raw = new Uint8Array(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter: none
    raw.set(rgb.subarray(y * width * 3, (y + 1) * width * 3), y * (1 + width * 3) + 1);
  }
  const header = new Uint8Array(13);
  const hv = new DataView(header.buffer);
  hv.setUint32(0, width);
  hv.setUint32(4, height);
  header.set([8, 2, 0, 0, 0], 8); // 8-bit, RGB, deflate, no filter, no interlace
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

export interface Spectrogram {
  png: Uint8Array;
  width: number;
  height: number;
}

/** Time runs left to right, frequency bottom (40 Hz) to top (16 kHz) on a log axis, loudness as heat. */
export function spectrogram(pcm: Pcm, maxWidth = 1200, height = 256): Spectrogram {
  const x = pcm.channels.length > 1 ? pcm.channels[0].map((v, i) => (v + pcm.channels[1][i]) / 2) : pcm.channels[0];
  const hop = Math.max(512, Math.ceil(x.length / maxWidth));
  const frames = stft(x, hop);
  const width = Math.max(1, frames.length);
  const binHz = pcm.sampleRate / 2048;
  const rgb = new Uint8Array(width * height * 3);
  const FLOOR_DB = -90;
  for (let col = 0; col < width; col++) {
    const mag = frames[col] ?? new Float32Array(1024);
    for (let row = 0; row < height; row++) {
      const f0 = F_LO * Math.pow(F_HI / F_LO, (height - 1 - row) / height);
      const f1 = F_LO * Math.pow(F_HI / F_LO, (height - row) / height);
      const k0 = Math.max(1, Math.floor(f0 / binHz));
      const k1 = Math.max(k0 + 1, Math.ceil(f1 / binHz));
      let peak = 0;
      for (let k = k0; k < k1 && k < mag.length; k++) peak = Math.max(peak, mag[k]);
      const level = 20 * Math.log10(peak + 1e-9);
      const [r, g, b] = heat((level - FLOOR_DB) / -FLOOR_DB);
      const at = (row * width + col) * 3;
      rgb[at] = r; rgb[at + 1] = g; rgb[at + 2] = b;
    }
  }
  return { png: encodePng(width, height, rgb), width, height };
}
