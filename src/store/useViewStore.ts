import { create } from 'zustand';

const KEY = 'patchcycle.miniMeters';

function readStored(): boolean {
  try {
    return localStorage.getItem(KEY) === 'on';
  } catch {
    return false;
  }
}

interface ViewState {
  showMiniMeters: boolean;
  toggleMiniMeters: () => void;
}

/** View switches that belong to this browser, not to the project. */
export const useViewStore = create<ViewState>((set, get) => ({
  showMiniMeters: readStored(),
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
