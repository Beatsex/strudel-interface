import React, { useEffect } from 'react';
import { CopyPlus, Plus, Trash2, X } from 'lucide-react';
import { barActions, canGrow } from './barMenu';
import { selectBars } from '../../store/barRange';
import type { BarRange } from '../../compiler/barEdit';
import { MAX_BARS } from '../../types/project';
import { isTypingTarget } from '../../commands';
import { tr } from '../../i18n';

/** Shown while bars are selected on the ruler: what is selected, and what can be done with it on all Tracks. */
export const BarRangeBar: React.FC<{ range: BarRange; totalBars: number }> = ({ range, totalBars }) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // An open menu takes Escape for itself
      if (e.key === 'Escape' && !e.defaultPrevented && !isTypingTarget(e.target) && !document.querySelector('[role="menu"]')) selectBars(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const icons = [Plus, CopyPlus, Trash2];
  const length = range.to - range.from;
  return (
    <div
      role="toolbar"
      aria-label={tr('Selected bars')}
      className="shrink-0 flex items-center gap-2 px-3 py-1 text-[11px] bg-[var(--surface-1)] text-zinc-200"
    >
      <span className="font-semibold">
        {length === 1 ? tr('Bar {0}', range.from + 1) : tr('Bars {0}–{1}', range.from + 1, range.to)}
      </span>
      <span className="text-zinc-400">{tr('on all tracks')}</span>
      {barActions(range, totalBars).map((action, i) => {
        const Icon = icons[i];
        return (
          <button
            key={action.label}
            type="button"
            onClick={action.run}
            disabled={action.disabled}
            title={action.disabled ? tr('The Arrangement would be longer than {0} bars', MAX_BARS) : undefined}
            className={`studio-btn flex items-center gap-1 px-2 py-0.5 rounded cursor-pointer disabled:opacity-40 disabled:cursor-default ${
              action.danger ? 'text-rose-300' : 'text-zinc-200 hover:text-white'
            }`}
          >
            <Icon className="w-3 h-3" />
            {action.label}
          </button>
        );
      })}
      {!canGrow(range, totalBars) && <span className="text-zinc-400">{tr('The Arrangement would be longer than {0} bars', MAX_BARS)}</span>}
      <button
        type="button"
        aria-label={tr('Clear bar selection')}
        title={tr('Clear bar selection')}
        onClick={() => selectBars(null)}
        className="ml-auto text-zinc-400 hover:text-zinc-100 cursor-pointer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
