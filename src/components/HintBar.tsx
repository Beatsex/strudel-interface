import React from 'react';
import { useHintStore } from '../store/useHintStore';
import { tr } from '../i18n';

/** Slim status line at the bottom: names the control under the pointer, its live value and how to act on it. */
export const HintBar: React.FC = () => {
  const hint = useHintStore((s) => s.hint);
  const valueColor =
    hint?.tone === 'warn' ? 'text-rose-300' : hint?.tone === 'active' ? 'text-[var(--accent-amber)]' : 'text-[var(--text-primary)]';
  return (
    <footer
      aria-label={tr('Hint bar')}
      className="h-6 shrink-0 flex items-center gap-3 px-3 bg-[var(--surface-1)] border-t border-[var(--border-subtle)] text-[11px] tabular-nums select-none overflow-hidden whitespace-nowrap"
    >
      {hint ? (
        <>
          <span className="text-[var(--text-secondary)]">{hint.label}</span>
          {hint.value && <span className={`font-mono ${valueColor}`}>{hint.value}</span>}
          {hint.shortcut && <span className="ml-auto text-[var(--text-muted)]">{hint.shortcut}</span>}
        </>
      ) : (
        <span className="text-[var(--text-muted)]">{tr('Hover a control to see what it does')}</span>
      )}
    </footer>
  );
};
