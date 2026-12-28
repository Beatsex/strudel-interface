import { noteMidi } from './clipPreview';

const PPQ = 480;
/** General MIDI drum keys for the sound names Strudel's drum machines use. */
export const DRUMS: Record<string, number> = {
  bd: 36, sbd: 36, kick: 36, rim: 37, rs: 37, sd: 38, snare: 38, cp: 39, clap: 39, hh: 42, chh: 42, oh: 46, ohh: 46,
  lt: 45, mt: 47, ht: 50, cr: 49, crash: 49, rd: 51, ride: 51, cb: 56, tb: 54, sh: 70,
};

export interface ExportNote {
  /** In quarter notes from the start. */
  start: number;
  length: number;
  key: number;
  velocity: number;
  drum: boolean;
}

export interface ExportHap {
  whole?: { begin: { valueOf(): number } };
  duration: { valueOf(): number };
  value: unknown;
  hasOnset: () => boolean;
}

/** The notes and drum hits of a pattern's events; `skipped` counts samples that are neither. */
export function notesOf(haps: ExportHap[], quartersPerCycle: number): { notes: ExportNote[]; skipped: number } {
  const notes: ExportNote[] = [];
  let skipped = 0;
  for (const hap of haps) {
    if (!hap.hasOnset()) continue;
    const value = (typeof hap.value === 'object' && hap.value ? hap.value : { note: hap.value }) as Record<string, unknown>;
    const sound = typeof value.s === 'string' ? value.s.split(':')[0].toLowerCase() : '';
    const drum = Object.hasOwn(DRUMS, sound);
    const freq = Number(value.freq);
    const key = drum ? DRUMS[sound] : noteMidi(value.note) ?? (freq > 0 ? 69 + 12 * Math.log2(freq / 440) : null);
    if (key === null) {
      skipped++;
      continue;
    }
    const velocity = Number(value.velocity ?? 1);
    notes.push({
      start: hap.whole!.begin.valueOf() * quartersPerCycle,
      length: hap.duration.valueOf() * quartersPerCycle,
      key: Math.max(0, Math.min(127, Math.round(key))),
      velocity: Math.max(1, Math.min(127, Math.round((Number.isFinite(velocity) ? velocity : 1) * 100))),
      drum,
    });
  }
  return { notes, skipped };
}

const bytesOf = (value: number, count: number) => Array.from({ length: count }, (_, i) => (value >> (8 * (count - 1 - i))) & 0xff);

function varLength(value: number): number[] {
  const out = [value & 0x7f];
  for (let v = value >> 7; v > 0; v >>= 7) out.unshift((v & 0x7f) | 0x80);
  return out;
}

const meta = (kind: number, data: number[]) => [0xff, kind, ...varLength(data.length), ...data];

function chunk(events: { tick: number; order: number; data: number[] }[]): number[] {
  events.sort((a, b) => a.tick - b.tick || a.order - b.order);
  let last = 0;
  const body: number[] = [];
  for (const e of events) {
    for (const b of varLength(e.tick - last)) body.push(b);
    for (const b of e.data) body.push(b);
    last = e.tick;
  }
  body.push(0, ...meta(0x2f, []));
  return [...'MTrk'].map((c) => c.charCodeAt(0)).concat(bytesOf(body.length, 4), body);
}

/** A format 1 Standard MIDI File: tempo and time signature first, then one track per part. */
export function midiFile(song: { bpm: number; beats: number; beatUnit: number; parts: { name: string; notes: ExportNote[] }[] }): Uint8Array {
  const chunks = [
    chunk([
      { tick: 0, order: 0, data: meta(0x51, bytesOf(Math.round(60_000_000 / song.bpm), 3)) },
      { tick: 0, order: 0, data: meta(0x58, [song.beats, Math.log2(song.beatUnit), 24, 8]) },
    ]),
  ];
  // Channel 10 is for drums, so melodies take the others in turn
  const free = [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15];
  song.parts.forEach((part, index) => {
    const played: { channel: number; key: number; velocity: number; on: number; off: number }[] = [];
    const held = new Map<number, (typeof played)[number]>();
    for (const n of [...part.notes].sort((a, b) => a.start - b.start)) {
      const channel = n.drum ? 9 : free[index % free.length];
      const on = Math.round(n.start * PPQ);
      const off = Math.max(on + 1, Math.round((n.start + n.length) * PPQ));
      const id = channel * 128 + n.key;
      const before = held.get(id);
      // The same key struck twice at once is one note; struck again while held, the first one ends there
      if (before?.on === on) continue;
      if (before && before.off > on) before.off = on;
      const note = { channel, key: n.key, velocity: n.velocity, on, off };
      held.set(id, note);
      played.push(note);
    }
    const events = [{ tick: 0, order: 0, data: meta(0x03, [...new TextEncoder().encode(part.name)]) }];
    for (const n of played) {
      events.push({ tick: n.on, order: 2, data: [0x90 | n.channel, n.key, n.velocity] });
      events.push({ tick: n.off, order: 1, data: [0x80 | n.channel, n.key, 0] });
    }
    chunks.push(chunk(events));
  });
  const header = [...'MThd'].map((c) => c.charCodeAt(0)).concat(bytesOf(6, 4), bytesOf(1, 2), bytesOf(chunks.length, 2), bytesOf(PPQ, 2));
  return new Uint8Array(header.concat(...chunks));
}
