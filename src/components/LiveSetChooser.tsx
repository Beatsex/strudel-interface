import React, { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { ChooseSet } from '../platform/openProjectFile';
import { tr } from '../i18n';

interface Pending { sets: string[]; resolve: (path: string | null) => void }
const useChooserStore = create<{ pending: Pending | null }>(() => ({ pending: null }));

/** Opens the dialog from non-React code; resolves with the chosen Set's path, or null on Cancel. */
export const chooseLiveSet: ChooseSet = (sets) =>
  new Promise((resolve) => {
    // A second request while one is open cancels the first
    useChooserStore.getState().pending?.resolve(null);
    useChooserStore.setState({ pending: { sets, resolve } });
  });

/** Asks which of several Live Sets in a folder to import. Mount once. */
export const LiveSetChooser: React.FC = () => {
  const pending = useChooserStore((s) => s.pending);
  const first = useRef<HTMLButtonElement>(null);

  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!pending) return;
    const before = document.activeElement as HTMLElement | null;
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        pending.resolve(null);
        useChooserStore.setState({ pending: null });
      } else if (e.key === 'Tab') {
        const buttons = [...(dialog.current?.querySelectorAll('button') ?? [])];
        const edge = buttons[e.shiftKey ? 0 : buttons.length - 1];
        // Keep Tab inside the dialog: wrap at the ends, and pull focus back in when it is outside
        if (document.activeElement === edge || !dialog.current?.contains(document.activeElement)) {
          e.preventDefault();
          buttons[e.shiftKey ? buttons.length - 1 : 0]?.focus();
        }
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      before?.focus();
    };
  }, [pending]);

  if (!pending) return null;
  const close = (path: string | null) => {
    pending.resolve(path);
    useChooserStore.setState({ pending: null });
  };
  const title = tr('Which Live Set should be imported?');
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-96 max-w-[90vw] studio-module rounded-lg border border-white/15 p-3 flex flex-col gap-2 text-xs text-zinc-200 shadow-xl"
      >
        <h2 className="font-semibold text-zinc-100">{title}</h2>
        <ul className="flex flex-col gap-1 max-h-60 overflow-y-auto">
          {pending.sets.map((path, i) => (
            <li key={path}>
              <button type="button" ref={i === 0 ? first : undefined} onClick={() => close(path)} className="studio-btn w-full px-3 py-1 rounded text-left text-[11px] break-all cursor-pointer">
                {path}
              </button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => close(null)} className="studio-btn self-end px-3 py-1 rounded cursor-pointer">
          {tr('Cancel')}
        </button>
      </div>
    </div>
  );
};
