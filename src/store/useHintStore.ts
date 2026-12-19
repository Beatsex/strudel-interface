import { create } from 'zustand';

export type HintTone = 'default' | 'active' | 'warn';

export interface Hint {
  /** What the control is, e.g. "Cutoff". */
  label: string;
  /** Live value readout, e.g. "1.2 kHz" or "−3.0 dB". */
  value?: string;
  /** Key or gesture that acts on it, e.g. "Shift = fine". */
  shortcut?: string;
  tone?: HintTone;
}

interface HintState {
  hint: Hint | null;
  setHint: (hint: Hint) => void;
  clearHint: () => void;
}

/** The one-line hint under the workspace: set while a control is hovered or dragged. */
export const useHintStore = create<HintState>((set) => ({
  hint: null,
  setHint: (hint) => set({ hint }),
  clearHint: () => set({ hint: null }),
}));
