/**
 * MIDI learn: hardware CC knobs drive any range input tagged with `data-midi-id`.
 * A CC sets the input's value and fires a native `input` event, so the control's own
 * onChange runs exactly as if the user had dragged it (store update, live ref, re-eval rules).
 */

const STORAGE_KEY = 'patchcycle.midiMap';

/** `"<channel>:<cc>"` (channel 1-16) → control id. */
export type MidiMap = Record<string, string>;

export interface CcMessage {
  channel: number;
  cc: number;
  value: number;
}

/** Control Change messages only; everything else (notes, clock, sysex) is ignored. */
export function parseCc(data: ArrayLike<number>): CcMessage | null {
  if (data.length < 3 || (data[0] & 0xf0) !== 0xb0) return null;
  return { channel: (data[0] & 0x0f) + 1, cc: data[1], value: data[2] };
}

export const ccKey = (m: Pick<CcMessage, 'channel' | 'cc'>) => `${m.channel}:${m.cc}`;

/** Map 0-127 onto [min, max], snapped to the input's step. */
export function scaleCc(value: number, min: number, max: number, step: number): number {
  const raw = min + (Math.max(0, Math.min(127, value)) / 127) * (max - min);
  if (!(step > 0)) return raw;
  const snapped = min + Math.round((raw - min) / step) * step;
  return Math.min(max, Math.max(min, Number(snapped.toFixed(6))));
}

/** One control per CC and one CC per control: learning replaces both old links. */
export function assign(map: MidiMap, key: string, controlId: string): MidiMap {
  const next: MidiMap = {};
  for (const [k, id] of Object.entries(map)) if (id !== controlId && k !== key) next[k] = id;
  next[key] = controlId;
  return next;
}

export function unassign(map: MidiMap, controlId: string): MidiMap {
  return Object.fromEntries(Object.entries(map).filter(([, id]) => id !== controlId));
}

export function loadMap(): MidiMap {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([k, v]) => /^\d+:\d+$/.test(k) && typeof v === 'string'),
    );
  } catch {
    return {};
  }
}

export function saveMap(map: MidiMap): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    // storage full or blocked: mappings just won't survive a reload
  }
}

/** Drive a tagged range input as if the user moved it. Returns false if it isn't on screen. */
export function applyCcToControl(controlId: string, value: number): boolean {
  const el = document.querySelector<HTMLInputElement>(`input[data-midi-id="${CSS.escape(controlId)}"]`);
  // shortcut: only controls currently rendered respond (e.g. modules of the open track), store-level routing if users want off-screen control
  if (!el || el.disabled) return false;
  const next = String(scaleCc(value, Number(el.min || 0), Number(el.max || 100), Number(el.step || 1)));
  if (el.value === next) return true;
  // React tracks the value property; the prototype setter bypasses it so onChange fires
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, next);
  el.dispatchEvent(new Event('input', { bubbles: true }));
  return true;
}

/** Note On and Note Off; a Note On with velocity 0 is an off. */
export function parseNote(data: ArrayLike<number>): { channel: number; note: number; velocity: number } | null {
  const kind = data[0] & 0xf0;
  if (data.length < 3 || (kind !== 0x90 && kind !== 0x80)) return null;
  return { channel: (data[0] & 0x0f) + 1, note: data[1], velocity: kind === 0x80 ? 0 : data[2] };
}

const listeners = new Set<(data: Uint8Array) => void>();
let midiAccess: MIDIAccess | null = null;

/** Listen on every MIDI input, including devices plugged in later. Returns a stop function. */
export async function listenToMidi(onMessage: (data: Uint8Array) => void): Promise<() => void> {
  // One access for all listeners: a port has room for one handler only
  const access = midiAccess ?? (await navigator.requestMIDIAccess());
  midiAccess = access;
  listeners.add(onMessage);
  const handler = (e: MIDIMessageEvent) => {
    if (e.data) for (const listener of listeners) listener(e.data);
  };
  const bindAll = () => access.inputs.forEach((input) => (input.onmidimessage = handler));
  bindAll();
  access.onstatechange = bindAll;
  return () => {
    listeners.delete(onMessage);
    if (listeners.size) return;
    access.onstatechange = null;
    access.inputs.forEach((input) => (input.onmidimessage = null));
    midiAccess = null;
  };
}
