import React, { useEffect, useRef, useState } from 'react';
import { useMenu } from './useMenu';

export interface ContextMenuItem {
  label: string;
  shortcut?: string;
  danger?: boolean;
  disabled?: boolean;
  run: () => void;
}

/**
 * Right-click menu. `open(e, items)` from an onContextMenu handler; render `menu` once anywhere.
 * Shares the app's one-open-menu rule, closes on Escape, outside click or scroll, and is keyboard navigable.
 */
export function useContextMenu(): {
  open: (e: React.MouseEvent, items: ContextMenuItem[]) => void;
  menu: React.ReactNode;
} {
  const [isOpen, setOpen] = useMenu();
  const [state, setState] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  const open = (e: React.MouseEvent, items: ContextMenuItem[]) => {
    e.preventDefault();
    e.stopPropagation();
    // Keep the menu on screen near the pointer
    const x = Math.min(e.clientX, window.innerWidth - 200);
    const y = Math.min(e.clientY, window.innerHeight - items.length * 30 - 12);
    setState({ x, y, items });
    setOpen(true);
  };

  useEffect(() => {
    if (!isOpen) return;
    ref.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const close = (e: Event) => {
      if (e.type === 'pointerdown' && ref.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('wheel', close, true);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('wheel', close, true);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKey);
    };
  }, [isOpen, setOpen]);

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    e.preventDefault();
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)') ?? [])];
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown' ? (i + 1) % buttons.length : (i - 1 + buttons.length) % buttons.length;
    buttons[next]?.focus();
  };

  const menu =
    isOpen && state ? (
      <div
        ref={ref}
        role="menu"
        onKeyDown={onMenuKey}
        onContextMenu={(e) => e.preventDefault()}
        style={{ left: state.x, top: state.y }}
        className="fixed z-[100] min-w-[180px] py-1 rounded-md bg-[var(--surface-2)] shadow-xl shadow-black/50 text-xs"
      >
        {state.items.map((item) => (
          <button
            key={item.label}
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              setOpen(false);
              item.run();
            }}
            className={`w-full flex items-center justify-between gap-4 px-3 py-1.5 text-left cursor-pointer disabled:opacity-40 disabled:cursor-default outline-none focus:bg-[var(--surface-3)] hover:bg-[var(--surface-3)] ${
              item.danger ? 'text-rose-300' : 'text-zinc-200'
            }`}
          >
            <span>{item.label}</span>
            {item.shortcut && <span className="text-[10px] font-mono text-zinc-500">{item.shortcut}</span>}
          </button>
        ))}
      </div>
    ) : null;

  return { open, menu };
}
