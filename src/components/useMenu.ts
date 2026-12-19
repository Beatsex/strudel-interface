import { useCallback, useRef, useSyncExternalStore } from 'react';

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
