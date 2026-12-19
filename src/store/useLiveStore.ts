import { create } from 'zustand';
import type { LiveSlot } from '../compiler/compileProject';

/** Track id -> clip id to launch, or null to stop that track. */
export type LiveLaunch = Record<string, string | null>;

interface LiveStoreState {
  /** When on, playback loops the launched clips instead of the arrangement. */
  enabled: boolean;
  slots: Record<string, LiveSlot>;
  setEnabled: (enabled: boolean) => void;
  /** Queue launches to land on bar `at` (absolute cycle), or apply them at once when `at` is null (stopped). */
  launch: (changes: LiveLaunch, at: number | null) => void;
  /** Transport stopped: land pending launches and realign every clip to cycle 0, where playback restarts. */
  settle: () => void;
}

const EMPTY: LiveSlot = { clipId: null, from: 0 };

export const useLiveStore = create<LiveStoreState>((set) => ({
  enabled: false,
  slots: {},
  setEnabled: (enabled) => set({ enabled }),
  launch: (changes, at) =>
    set((state) => {
      const slots = { ...state.slots };
      for (const [trackId, clipId] of Object.entries(changes)) {
        let slot = slots[trackId] ?? EMPTY;
        if (at === null) {
          slots[trackId] = { clipId, from: 0 };
          continue;
        }
        // A launch queued for an earlier bar has already landed by now
        if (slot.queued && slot.queued.at < at) slot = { clipId: slot.queued.clipId, from: slot.queued.at };
        slots[trackId] = { clipId: slot.clipId, from: slot.from, queued: { clipId, at } };
      }
      return { slots };
    }),
  settle: () =>
    set((state) => {
      const slots: Record<string, LiveSlot> = {};
      for (const [trackId, slot] of Object.entries(state.slots)) {
        slots[trackId] = { clipId: slot.queued ? slot.queued.clipId : slot.clipId, from: 0 };
      }
      return { slots };
    }),
}));

/** What a slot plays at `bar`: the queued clip once its bar has come, otherwise the current one. */
export function clipAtBar(slot: LiveSlot | undefined, bar: number): string | null {
  if (!slot) return null;
  return slot.queued && bar >= slot.queued.at ? slot.queued.clipId : slot.clipId;
}
