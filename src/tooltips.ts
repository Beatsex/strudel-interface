import { useSyncExternalStore } from 'react';
import { type HintTone, useHintStore } from './store/useHintStore';

const KEY = 'patchcycle.tooltips';
const EVENT = 'patchcycle:tooltipschange';

/** Hover hints that explain controls in plain words; on unless turned off in this browser. */
export function tooltipsEnabled(): boolean {
  try {
    return localStorage.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function setTooltips(on: boolean): void {
  try {
    localStorage.setItem(KEY, on ? 'on' : 'off');
  } catch {
    // storage blocked: the setting lasts until reload
  }
  window.dispatchEvent(new Event(EVENT));
}

export function useTooltips(): boolean {
  return useSyncExternalStore((cb) => {
    window.addEventListener(EVENT, cb);
    return () => window.removeEventListener(EVENT, cb);
  }, tooltipsEnabled);
}

export interface HintOptions {
  value?: string;
  shortcut?: string;
  tone?: HintTone;
}

/** Spread onto any element: hovering it shows `label` (and value / shortcut) in the hint bar. */
export function hintProps(label: string, opts: HintOptions = {}) {
  return {
    onPointerEnter: () => useHintStore.getState().setHint({ label, ...opts }),
    onPointerLeave: () => useHintStore.getState().clearHint(),
  };
}
