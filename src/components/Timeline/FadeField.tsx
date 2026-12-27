import React, { useEffect, useRef } from 'react';
import { clipFades } from '../../compiler/fades';
import { timeSignature } from '../../compiler/timeSignature';
import { useHintStore } from '../../store/useHintStore';
import { useProjectStore } from '../../store/useProjectStore';
import type { TimelineClip } from '../../types/project';
import { tr } from '../../i18n';

/** One of a Clip's two fades, in bars. Typing commits on Enter or on leaving the field, the arrows at once. */
export const FadeField: React.FC<{ trackId: string; clip: TimelineClip; side: 'fadeIn' | 'fadeOut' }> = ({ trackId, clip, side }) => {
  const updateClip = useProjectStore((s) => s.updateClip);
  const step = useProjectStore((s) => 1 / timeSignature(s.project).beats);
  const shown = String(Math.round(clipFades(clip)[side] * 1000) / 1000);
  const input = useRef<HTMLInputElement>(null);
  const id = side === 'fadeIn' ? 'clip-fade-in' : 'clip-fade-out';

  useEffect(() => {
    if (input.current) input.current.value = shown;
  }, [shown]);

  /** Typed and not yet taken over. */
  const typed = useRef<string | null>(null);
  const commit = useRef(() => {});
  commit.current = () => {
    if (typed.current === null) return;
    const fades = clipFades(clip);
    const other = side === 'fadeIn' ? fades.fadeOut : fades.fadeIn;
    const bars = Math.max(0, Math.min(clip.lengthBars - other, Number(typed.current) || 0));
    typed.current = null;
    updateClip(trackId, clip.id, { [`${side}Bars`]: bars || undefined });
    if (input.current) input.current.value = String(Math.round(bars * 1000) / 1000);
  };

  // React's onChange fires on every keystroke; the native `change` waits until the number is finished
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const take = () => commit.current();
    el.addEventListener('change', take);
    // Clicking another Clip takes the field away before it could report the change
    return () => {
      el.removeEventListener('change', take);
      take();
    };
  }, []);

  const label = side === 'fadeIn' ? tr('Fade in') : tr('Fade out');
  const hint = () => useHintStore.getState().setHint({ label, value: tr('{0} bars', shown), shortcut: tr('Type a number, 0 removes it') });
  const clearHint = () => useHintStore.getState().clearHint();

  return (
    <div className="flex items-center gap-1">
      <label htmlFor={id} className="text-[11px] text-zinc-400 whitespace-nowrap">
        {label}
      </label>
      <input
        id={id}
        ref={input}
        type="number"
        min={0}
        max={clip.lengthBars}
        // Counted from 0, so the arrows move in beats
        step={step}
        defaultValue={shown}
        onInput={(e) => (typed.current = e.currentTarget.value)}
        onPointerEnter={hint}
        onPointerLeave={clearHint}
        onFocus={hint}
        onBlur={clearHint}
        title={
          side === 'fadeIn'
            ? tr('Bars over which the Clip comes in from silence. 0 removes the fade. Live mode plays no fades.')
            : tr('Bars over which the Clip goes out to silence. 0 removes the fade. Live mode plays no fades.')
        }
        // Leaving the field hands Undo and Space back to the app
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            typed.current = null;
            e.currentTarget.value = shown;
          }
          if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
        }}
        className="w-14 studio-well border border-white/12 rounded px-1 py-0.5 font-mono text-xs text-zinc-200 text-center tabular-nums focus:outline-none focus:border-amber-400/70"
      />
    </div>
  );
};
