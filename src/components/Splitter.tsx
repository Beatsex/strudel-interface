import React, { useCallback, useEffect, useRef, useState } from 'react';
import { tr } from '../i18n';

/** Panel sizes are a per-browser preference, so they live in localStorage, never in the shared project. */
const LAYOUT_KEY = 'patchcycle.layout.v1';

export const PANEL_DEFAULTS = { arrangement: 320, mixer: 476, code: 328 } as const;
/** Room for two channel strips beside the master strip; the default has room for four. */
export const MIXER_MIN = 284;
export type PanelName = keyof typeof PANEL_DEFAULTS;
export type PanelSizes = Record<PanelName, number>;

/** Parse stored sizes defensively: anything missing or not a finite positive number falls back to its default. */
export function parsePanelSizes(raw: string | null): PanelSizes {
  let stored: Record<string, unknown> = {};
  try {
    const parsed: unknown = JSON.parse(raw ?? '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) stored = parsed as Record<string, unknown>;
  } catch {
    // corrupt value: use defaults
  }
  const sizes = { ...PANEL_DEFAULTS } as PanelSizes;
  for (const name of Object.keys(PANEL_DEFAULTS) as PanelName[]) {
    const v = stored[name];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) sizes[name] = Math.round(v);
  }
  return sizes;
}

export function usePanelSizes() {
  const [sizes, setSizes] = useState<PanelSizes>(() => parsePanelSizes(localStorage.getItem(LAYOUT_KEY)));
  const setSize = useCallback((name: PanelName, value: number) => {
    setSizes((prev) => {
      const next = { ...prev, [name]: Math.round(value) };
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
      return next;
    });
  }, []);
  return [sizes, setSize] as const;
}

/** Clamp into [min, max]; when max < min (window too small), min wins so a panel never collapses. */
export const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));

interface SplitterProps {
  /** 'horizontal' divides stacked panels (drag up/down); 'vertical' divides side-by-side panels (drag left/right). */
  orientation: 'horizontal' | 'vertical';
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  /** The panel grows when dragging left/up, as for panels docked on the right. */
  invert?: boolean;
  onChange: (value: number) => void;
}

export const Splitter: React.FC<SplitterProps> = ({ orientation, label, value, min, max, defaultValue, invert, onChange }) => {
  const drag = useRef<{ start: number; startValue: number } | null>(null);
  const vertical = orientation === 'vertical';
  const sign = invert ? -1 : 1;

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { start: vertical ? e.clientX : e.clientY, startValue: value };
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const delta = (vertical ? e.clientX : e.clientY) - drag.current.start;
    onChange(clamp(drag.current.startValue + sign * delta, min, max));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    const grow = vertical ? (invert ? 'ArrowLeft' : 'ArrowRight') : invert ? 'ArrowUp' : 'ArrowDown';
    const shrink = vertical ? (invert ? 'ArrowRight' : 'ArrowLeft') : invert ? 'ArrowDown' : 'ArrowUp';
    if (e.key === grow) onChange(clamp(value + step, min, max));
    else if (e.key === shrink) onChange(clamp(value - step, min, max));
    else if (e.key === 'Home') onChange(min);
    else if (e.key === 'End') onChange(clamp(max, min, max));
    else if (e.key === 'Enter') onChange(clamp(defaultValue, min, max));
    else return;
    e.preventDefault();
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={orientation}
      aria-valuenow={Math.round(value)}
      aria-valuemin={min}
      aria-valuemax={Math.round(Math.max(min, max))}
      title={tr('{0}: drag to resize, double-click to reset', label)}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onDoubleClick={() => onChange(clamp(defaultValue, min, max))}
      onKeyDown={onKeyDown}
      className={`group relative shrink-0 z-10 touch-none select-none outline-none ${
        vertical ? 'w-px cursor-col-resize bg-white/10' : 'h-px cursor-row-resize bg-white/10'
      }`}
    >
      {/* wider invisible hit area so the 1px line is easy to grab */}
      <span
        className={`absolute ${vertical ? 'inset-y-0 -left-1 -right-1' : 'inset-x-0 -top-1 -bottom-1'} group-hover:bg-white/15 group-active:bg-amber-400/60 group-focus-visible:bg-amber-400/60`}
      />
    </div>
  );
};

/** Re-render on window resize so panel limits follow the viewport. */
export function useViewport() {
  const [vp, setVp] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setVp({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return vp;
}
