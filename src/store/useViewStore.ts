import { create } from 'zustand';

const KEY = 'patchcycle.miniMeters';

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
  /** Left browser dock (samples, presets, modules). */
  showBrowser: boolean;
  toggleBrowser: () => void;
  browserWidth: number;
  setBrowserWidth: (w: number) => void;
  showMiniMeters: boolean;
  toggleMiniMeters: () => void;
  /** Piano roll: faint notes of the other tracks behind the active clip. On by default. */
  showGhostNotes: boolean;
  toggleGhostNotes: () => void;
}

/** View switches that belong to this browser, not to the project. */
export const useViewStore = create<ViewState>((set, get) => ({
  showMiniMeters: readFlag(KEY, false),
  showBrowser: readFlag(BROWSER_KEY, true),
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
}));
