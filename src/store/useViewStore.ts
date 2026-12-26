import { create } from 'zustand';

const KEY = 'patchcycle.miniMeters';
const METER_PRESET_KEY = 'patchcycle.meterPreset';

/** What the master meter bar shows. Peak level and clip light are always there. */
export const METER_PRESETS = [
  { id: 'all', label: 'All meters', shows: ['wave', 'spectrum', 'stereo'], tall: false },
  { id: 'wave', label: 'Waveform', shows: ['wave'], tall: false },
  { id: 'spectrum', label: 'Large spectrum', shows: ['spectrum'], tall: true },
  { id: 'stereo', label: 'Large stereo field', shows: ['wave', 'stereo'], tall: true },
] as const;
export type MeterPreset = (typeof METER_PRESETS)[number]['id'];

/** Anything that isn't a known preset id falls back to all meters. */
export const parseMeterPreset = (raw: unknown): MeterPreset => METER_PRESETS.find((p) => p.id === raw)?.id ?? 'all';

function readMeterPreset(): MeterPreset {
  try {
    return parseMeterPreset(localStorage.getItem(METER_PRESET_KEY));
  } catch {
    return 'all';
  }
}

const GHOST_KEY = 'patchcycle.ghostNotes';
const BROWSER_KEY = 'patchcycle.browser';
const BROWSER_WIDTH_KEY = 'patchcycle.browserWidth';
export const BROWSER_WIDTH = { min: 200, max: 480, default: 260 } as const;

/** An on/off setting remembered in this browser. */
export function readFlag(key: string, fallback: boolean): boolean {
  try {
    const stored = localStorage.getItem(key);
    return stored ? stored === 'on' : fallback;
  } catch {
    return fallback;
  }
}

/** Remembers an on/off setting and returns it. */
export function saveFlag(key: string, on: boolean): boolean {
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // storage blocked: lasts until reload
  }
  return on;
}

function readBrowserWidth(): number {
  try {
    const v = Number(localStorage.getItem(BROWSER_WIDTH_KEY));
    return Number.isFinite(v) && v > 0 ? Math.round(v) : BROWSER_WIDTH.default;
  } catch {
    return BROWSER_WIDTH.default;
  }
}

interface ViewState {
  /** What the last autosave could not store. */
  autosaveFailed: 'project' | 'snapshots' | null;
  /** Left browser dock (samples, presets, modules). */
  showBrowser: boolean;
  toggleBrowser: () => void;
  browserWidth: number;
  setBrowserWidth: (w: number) => void;
  showMiniMeters: boolean;
  toggleMiniMeters: () => void;
  meterPreset: MeterPreset;
  /** Picks a preset and shows the meters if they are hidden. */
  setMeterPreset: (preset: MeterPreset) => void;
  /** Piano roll: faint notes of the other tracks behind the active clip. On by default. */
  showGhostNotes: boolean;
  toggleGhostNotes: () => void;
}

/** View switches that belong to this browser, not to the project. */
export const useViewStore = create<ViewState>((set, get) => ({
  autosaveFailed: null,
  showMiniMeters: readFlag(KEY, false),
  showBrowser: readFlag(BROWSER_KEY, false),
  toggleBrowser: () => set({ showBrowser: saveFlag(BROWSER_KEY, !get().showBrowser) }),
  browserWidth: readBrowserWidth(),
  setBrowserWidth: (w) => {
    try {
      localStorage.setItem(BROWSER_WIDTH_KEY, String(Math.round(w)));
    } catch {
      // storage blocked: lasts until reload
    }
    set({ browserWidth: Math.round(w) });
  },
  showGhostNotes: readFlag(GHOST_KEY, true),
  toggleGhostNotes: () => set({ showGhostNotes: saveFlag(GHOST_KEY, !get().showGhostNotes) }),
  toggleMiniMeters: () => set({ showMiniMeters: saveFlag(KEY, !get().showMiniMeters) }),
  meterPreset: readMeterPreset(),
  setMeterPreset: (meterPreset) => {
    try {
      localStorage.setItem(METER_PRESET_KEY, meterPreset);
    } catch {
      // storage blocked: lasts until reload
    }
    set({ meterPreset, showMiniMeters: saveFlag(KEY, true) });
  },
}));
