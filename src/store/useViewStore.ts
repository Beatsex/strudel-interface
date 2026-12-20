import { create } from 'zustand';

const KEY = 'patchcycle.miniMeters';

function readStored(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

const GHOST_KEY = 'patchcycle.ghostNotes';

function readGhost(): boolean {
  try {
    return localStorage.getItem(GHOST_KEY) !== 'off';
  } catch {
    return true;
  }
}

const BROWSER_KEY = 'patchcycle.browser';
const BROWSER_WIDTH_KEY = 'patchcycle.browserWidth';
export const BROWSER_WIDTH = { min: 200, max: 480, default: 260 } as const;

function readBrowser(): boolean {
  try {
    return localStorage.getItem(BROWSER_KEY) !== 'off';
  } catch {
    return true;
  }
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
  showMiniMeters: readStored(),
  showBrowser: readBrowser(),
  toggleBrowser: () => {
    const next = !get().showBrowser;
    try {
      localStorage.setItem(BROWSER_KEY, next ? 'on' : 'off');
    } catch {
      // storage blocked: lasts until reload
    }
    set({ showBrowser: next });
  },
  browserWidth: readBrowserWidth(),
  setBrowserWidth: (w) => {
    try {
      localStorage.setItem(BROWSER_WIDTH_KEY, String(Math.round(w)));
    } catch {
      // storage blocked: lasts until reload
    }
    set({ browserWidth: Math.round(w) });
  },
  showGhostNotes: readGhost(),
  toggleGhostNotes: () => {
    const next = !get().showGhostNotes;
    try {
      localStorage.setItem(GHOST_KEY, next ? 'on' : 'off');
    } catch {
      // storage blocked: lasts until reload
    }
    set({ showGhostNotes: next });
  },
  toggleMiniMeters: () => {
    const next = !get().showMiniMeters;
    try {
      localStorage.setItem(KEY, next ? 'on' : 'off');
    } catch {
      // storage blocked: lasts until reload
    }
    set({ showMiniMeters: next });
  },
}));
