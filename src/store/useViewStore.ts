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

interface ViewState {
  showMiniMeters: boolean;
  toggleMiniMeters: () => void;
  /** Piano roll: faint notes of the other tracks behind the active clip. On by default. */
  showGhostNotes: boolean;
  toggleGhostNotes: () => void;
}

/** View switches that belong to this browser, not to the project. */
export const useViewStore = create<ViewState>((set, get) => ({
  showMiniMeters: readStored(),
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
