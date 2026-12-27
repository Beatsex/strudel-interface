import React, { useEffect, useRef, useState } from 'react';
import { useProjectStore } from '../../store/useProjectStore';
import { contentEnd, lastClipEnd, MAX_BARS } from '../../types/project';
import { tr } from '../../i18n';

/** How many bars the Project has. Typing commits on Enter or on leaving the field, the arrows at once. */
export const BarCount: React.FC = () => {
  const totalBars = useProjectStore((s) => s.project.totalBars);
  const setTotalBars = useProjectStore((s) => s.setTotalBars);
  const usedEnd = useProjectStore((s) => contentEnd(s.project));
  const input = useRef<HTMLInputElement>(null);
  /** Set when a Clip or Section kept the song longer than was asked for; `end` is the bar line it could be shortened to. */
  const [stopped, setStopped] = useState<{ end: number; clip: boolean } | null>(null);

  useEffect(() => {
    if (input.current) input.current.value = String(totalBars);
  }, [totalBars]);

  // The message stays until it is clicked away or what it says stops being true
  useEffect(() => {
    if (stopped && (stopped.end !== totalBars || stopped.end !== usedEnd)) setStopped(null);
  }, [stopped, totalBars, usedEnd]);

  // React's onChange fires on every keystroke; the native `change` waits until the number is finished
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const commit = () => {
      const { project } = useProjectStore.getState();
      const wanted = Math.round(Number(el.value));
      const end = contentEnd(project);
      if (wanted >= 1) setTotalBars(wanted);
      setStopped(wanted >= 1 && wanted < end ? { end, clip: lastClipEnd(project) === end } : null);
      el.value = String(useProjectStore.getState().project.totalBars);
    };
    el.addEventListener('change', commit);
    return () => el.removeEventListener('change', commit);
  }, [setTotalBars]);

  return (
    <div className="relative flex items-center gap-1">
      <label htmlFor="bar-count-input">{tr('Bars')}</label>
      <input
        id="bar-count-input"
        ref={input}
        type="number"
        min={1}
        max={Math.max(MAX_BARS, totalBars)}
        defaultValue={totalBars}
        title={tr('How many bars the Project has. Type a number, or use the up and down arrows.')}
        // Leaving the field hands Undo and Space back to the app
        onKeyDown={(e) => {
          if (e.key === 'Escape') e.currentTarget.value = String(totalBars);
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
        className="w-12 studio-well rounded px-1 font-mono text-zinc-200 text-center tabular-nums focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400"
      />
      {stopped && (
        <div role="alert" className="absolute left-0 top-full mt-1.5 z-50 w-56 rounded bg-[var(--surface-2)] shadow-lg">
          <button
            type="button"
            onClick={() => setStopped(null)}
            title={tr('Click to dismiss')}
            className="rounded px-2 py-1 text-left text-[11px] font-normal bg-rose-500/20 text-rose-200 border border-rose-500/35 cursor-pointer"
          >
            {stopped.clip
              ? tr('A Clip ends at bar {0}. Move, shorten or delete it to make the Project shorter than that.', stopped.end)
              : tr('A Section starts at bar {0}. Remove it to make the Project shorter than that.', stopped.end)}{' '}
            ×
          </button>
        </div>
      )}
    </div>
  );
};
