import React, { useEffect, useRef } from 'react';
import { useHintStore } from '../../store/useHintStore';
import { faderToGain, formatDb, gainToFader } from '../../engine/units';
import { tr } from '../../i18n';

export interface HFaderProps {
  label: string;
  /** Linear gain, 0 to 2 (+6 dB). */
  gain: number;
  onChange: (gain: number) => void;
  width?: number;
}

/** Fader position after dragging `dxPx` pixels right; Shift divides the speed by 10. */
export function faderDrag(position: number, dxPx: number, widthPx: number, fine: boolean): number {
  return Math.min(1, Math.max(0, position + dxPx / Math.max(1, widthPx) / (fine ? 10 : 1)));
}

/** Gain after one wheel move: a notch is 0.5 dB (0.1 with Shift); from silence it starts at -60 dB. */
export function faderWheel(gain: number, deltaY: number, fine: boolean): number {
  const notches = Math.max(-5, Math.min(5, -deltaY / 100));
  if (notches === 0) return gain;
  const stepDb = (fine ? 0.1 : 0.5) * Math.sign(notches) * Math.max(1, Math.round(Math.abs(notches)));
  const db = gain > 0 ? 20 * Math.log10(gain) : -60;
  const next = db + stepDb;
  if (next <= -60) return 0;
  return Math.min(2, 10 ** (next / 20));
}

const ZERO_DB = gainToFader(1);

/**
 * Horizontal track fader with the mixer's fader law: 0 dB sits at about 71% of the travel.
 * Drag or wheel to move, Shift for fine, double-click or Alt+click resets to 0 dB, arrows step 0.5 dB.
 */
export const HFader: React.FC<HFaderProps> = ({ label, gain, onChange, width = 56 }) => {
  const el = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; pos: number } | null>(null);
  const live = useRef({ gain, onChange, label });
  live.current = { gain, onChange, label };

  const show = (g: number, tone: 'default' | 'active' = 'default') =>
    useHintStore.getState().setHint({
      label,
      value: formatDb(g),
      shortcut: tr('Drag or wheel, Shift for fine steps, double-click for 0 dB'),
      tone,
    });
  const set = (g: number) => {
    onChange(g);
    show(g, 'active');
  };

  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const f = live.current;
      const next = faderWheel(f.gain, e.deltaY, e.shiftKey);
      if (next === f.gain) return;
      f.onChange(next);
      useHintStore.getState().setHint({ label: f.label, value: formatDb(next), tone: 'active' });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const pos = gainToFader(gain);
  const db = gain > 0 ? 20 * Math.log10(gain) : -Infinity;

  return (
    <div
      ref={el}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={-60}
      aria-valuemax={6}
      aria-valuenow={Number.isFinite(db) ? Math.round(db * 10) / 10 : -60}
      aria-valuetext={formatDb(gain)}
      title={`${label}: ${formatDb(gain)}`}
      className="nodrag nowheel relative h-6 shrink-0 cursor-ew-resize touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-amber-400/70 rounded"
      style={{ width }}
      onClick={(e) => e.stopPropagation()}
      onDoubleClick={(e) => {
        e.stopPropagation();
        set(1);
      }}
      onPointerEnter={() => show(gain)}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.stopPropagation();
        if (e.altKey) {
          set(1);
          return;
        }
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, pos };
        show(gain, 'active');
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.pos = faderDrag(d.pos, e.clientX - d.x, width - 8, e.shiftKey);
        d.x = e.clientX;
        set(faderToGain(d.pos));
      }}
      onPointerUp={(e) => {
        drag.current = null;
        if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      }}
      onKeyDown={(e) => {
        const dir = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -1 : 0;
        if (!dir) return;
        e.preventDefault();
        e.stopPropagation();
        set(faderWheel(gain, -dir * 100, e.shiftKey));
      }}
    >
      {/* Track: a thin groove with the 0 dB tick */}
      <div className="absolute left-1 right-1 top-1/2 -translate-y-1/2 h-[3px] rounded-full bg-[var(--surface-well)] border border-[var(--border-subtle)]" />
      <div
        className="absolute top-1/2 -translate-y-1/2 left-1 h-[3px] rounded-full bg-amber-400/70"
        style={{ width: `calc((100% - 8px) * ${pos})` }}
      />
      <div
        className="absolute top-[5px] bottom-[5px] w-px bg-[var(--text-muted)] opacity-60"
        style={{ left: `calc(4px + (100% - 8px) * ${ZERO_DB})` }}
      />
      {/* Cap */}
      <div
        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[7px] h-[14px] rounded-[2px] bg-zinc-200 border border-zinc-500 shadow-sm"
        style={{ left: `calc(4px + (100% - 8px) * ${pos})` }}
      />
    </div>
  );
};
