import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

// One open menu, popover or context menu across the whole app: opening one closes the rest
let current: symbol | null = null;
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => listeners.delete(cb);
};
const setCurrent = (next: symbol | null) => {
  current = next;
  for (const cb of listeners) cb();
};

/** Drop-in for `useState(false)` on a menu's open flag, with at most one menu open at a time. */
export function useMenu(): [boolean, (next: boolean | ((open: boolean) => boolean)) => void] {
  const id = useRef(Symbol('menu')).current;
  const open = useSyncExternalStore(subscribe, () => current === id);
  const setOpen = useCallback(
    (next: boolean | ((open: boolean) => boolean)) => {
      const want = typeof next === 'function' ? next(current === id) : next;
      if (want) setCurrent(id);
      else if (current === id) setCurrent(null);
    },
    [id],
  );
  return [open, setOpen];
}

/** Room for a popover between its button and the hint bar, so a long one scrolls instead of leaving the screen. */
export const roomBelow = (anchor: HTMLElement | null) => window.innerHeight - (anchor?.getBoundingClientRect().bottom ?? 0) - 36;

/** Closes an open popover on Escape or a press outside. Put the ref on the element around its button and panel. */
export function useDismiss<T extends HTMLElement>(open: boolean, setOpen: (open: boolean) => void) {
  const ref = useRef<T>(null);
  useEffect(() => {
    if (!open) return;
    const onPress = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      ref.current?.querySelector('button')?.focus();
    };
    window.addEventListener('pointerdown', onPress, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onPress, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open, setOpen]);
  return ref;
}
