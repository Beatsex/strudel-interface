import React, { useEffect, useRef, useState } from 'react';
import { useContextMenu } from '../ContextMenu';
import { useHintStore } from '../../store/useHintStore';
import { tr } from '../../i18n';

export interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  /** Double-click, Alt+click and the menu's Reset go here. */
  defaultValue?: number;
  /** Value text for the hint bar and the exact-value box, e.g. formatDb. */
  format?: (value: number) => string;
  /** Snap to this step (e.g. 1 for whole numbers). */
  step?: number;
  /** Spread the travel evenly over octaves, for frequencies; `min` must be above 0. Snaps to whole numbers. */
  log?: boolean;
  size?: number;
  disabled?: boolean;
  /** Adds "MIDI learn" to the right-click menu. */
  onMidiLearn?: () => void;
  /** Makes the knob a MIDI learn target (same ids as the range sliders use). */
  midiId?: string;
}

/** Pixels of vertical drag that sweep the whole range; Shift divides the speed by FINE. */
export const DRAG_RANGE_PX = 200;
export const FINE = 10;

export function clampValue(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/** New value after dragging `dyPx` pixels up (positive) or down (negative). */
export function dragValue(start: number, dyPx: number, min: number, max: number, fine: boolean): number {
  const per = (max - min) / DRAG_RANGE_PX / (fine ? FINE : 1);
  return clampValue(start + dyPx * per, min, max);
}

export function snap(v: number, step: number | undefined, min: number): number {
  return step ? min + Math.round((v - min) / step) * step : v;
}

/**
 * New value after a mouse-wheel move: one notch (about 100 px of deltaY) moves one step, or 1% of the
 * range when the knob has no step; Shift divides by FINE. Wheel up raises the value.
 */
export function wheelValue(
  value: number,
  deltaY: number,
  min: number,
  max: number,
  step: number | undefined,
  fine: boolean,
): number {
  const unit = (step ?? (max - min) / 100) / (fine && !step ? FINE : 1);
  const notches = Math.max(-5, Math.min(5, -deltaY / 100));
  const moved = notches === 0 ? 0 : Math.sign(notches) * Math.max(1, Math.round(Math.abs(notches))) * unit;
  return clampValue(value + moved, min, max);
}

/** Position 0..1 of a value on a logarithmic travel, and back. */
export const toLog = (v: number, min: number, max: number): number => Math.log(clampValue(v, min, max) / min) / Math.log(max / min);
export const fromLog = (t: number, min: number, max: number): number => min * (max / min) ** clampValue(t, 0, 1);

const START = -135;
const SWEEP = 270;

function polar(cx: number, cy: number, r: number, deg: number): [number, number] {
  const a = ((deg - 90) * Math.PI) / 180;
  return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
}

function arc(cx: number, cy: number, r: number, from: number, to: number): string {
  const [x1, y1] = polar(cx, cy, r, from);
  const [x2, y2] = polar(cx, cy, r, to);
  return `M ${x1} ${y1} A ${r} ${r} 0 ${to - from > 180 ? 1 : 0} 1 ${x2} ${y2}`;
}

/** Rotary knob: vertical drag, Shift = fine, double-click / Alt+click = reset, right-click = menu with exact entry. */
export const Knob: React.FC<KnobProps> = ({
  label,
  value,
  min,
  max,
  onChange,
  defaultValue,
  format = (v) => String(Math.round(v * 1000) / 1000),
  step: stepProp,
  log = false,
  size = 28,
  disabled,
  onMidiLearn,
  midiId,
}) => {
  const step = log ? 1 : stepProp;
  const drag = useRef<{ y: number; value: number } | null>(null);
  const el = useRef<HTMLDivElement>(null);
  // The wheel listener is attached once, so it reads the latest props from here
  const live = useRef({ value, min, max, step, log, disabled, onChange, format, label });
  live.current = { value, min, max, step, log, disabled, onChange, format, label };
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const { open, menu } = useContextMenu();

  const show = (v: number, tone: 'default' | 'active' = 'default') =>
    useHintStore.getState().setHint({
      label,
      value: format(v),
      shortcut: tr('Shift for fine steps, double-click to reset, right-click for the menu'),
      tone,
    });
  const commit = (v: number, exact = false) => {
    const next = clampValue(exact ? v : snap(v, step, min), min, max);
    onChange(next);
    return next;
  };
  const reset = () => {
    if (defaultValue !== undefined) show(commit(defaultValue, true));
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0 || editing) return;
    if (e.altKey) {
      reset();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { y: e.clientY, value };
    show(value, 'active');
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    // Apply each move incrementally so toggling Shift mid-drag does not make the value jump.
    d.value = log
      ? fromLog(dragValue(toLog(d.value, min, max), d.y - e.clientY, 0, 1, e.shiftKey), min, max)
      : dragValue(d.value, d.y - e.clientY, min, max, e.shiftKey);
    d.y = e.clientY;
    show(commit(d.value), 'active');
  };
  const endDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    show(value);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled) return;
    const unit = (step ?? (max - min) / 100) / (e.shiftKey && !step ? FINE : 1);
    const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    // On a log travel one press is 2% of it, at least one whole step
    const next = log ? fromLog(toLog(value, min, max) + (dir * 0.02) / (e.shiftKey ? FINE : 1), min, max) : value + dir * unit;
    show(commit(Math.abs(next - value) < 1 && log ? value + dir : next), 'active');
  };

  // The mouse wheel turns the knob. A native, non-passive listener, so the page and the patch canvas
  // (which zooms on the wheel) do not scroll or zoom while the pointer is over a knob.
  useEffect(() => {
    const node = el.current;
    if (!node) return;
    const onWheel = (e: WheelEvent) => {
      const k = live.current;
      if (k.disabled || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      e.stopPropagation();
      const raw = k.log
        ? fromLog(wheelValue(toLog(k.value, k.min, k.max), e.deltaY, 0, 1, undefined, e.shiftKey), k.min, k.max)
        : wheelValue(k.value, e.deltaY, k.min, k.max, k.step, e.shiftKey);
      const next = clampValue(snap(raw, k.step, k.min), k.min, k.max);
      if (next === k.value) return;
      k.onChange(next);
      useHintStore.getState().setHint({
        label: k.label,
        value: k.format(next),
        shortcut: tr('Wheel or drag to turn, Shift for fine steps, double-click to reset'),
        tone: 'active',
      });
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, [editing]);

  const startEdit = () => {
    // The raw value, since that is what gets committed: "20 ms" must not come back as 20 seconds
    setDraft(String(Math.round(value * 1e4) / 1e4));
    setEditing(true);
  };
  const finishEdit = (apply: boolean) => {
    setEditing(false);
    const n = parseFloat(draft.replace(',', '.'));
    if (apply && Number.isFinite(n)) commit(n, true);
  };

  const t = max === min ? 0 : log ? toLog(value, min, max) : clampValue((value - min) / (max - min), 0, 1);
  const angle = START + SWEEP * t;
  // A range with both signs fills from its zero, so the arc shows how far from neutral it is
  const rest = START + SWEEP * (min < 0 && max > 0 ? -min / (max - min) : 0);
  const c = size / 2;
  const r = c - 3;
  const [px, py] = polar(c, c, r - 2, angle);

  if (editing) {
    return (
      <input
        autoFocus
        aria-label={tr('{0} exact value', label)}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => finishEdit(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') finishEdit(true);
          if (e.key === 'Escape') finishEdit(false);
          e.stopPropagation();
        }}
        style={{ width: Math.max(size, 44) }}
        className="h-6 px-1 text-[11px] font-mono tabular-nums bg-[var(--surface-well)] text-[var(--text-primary)] rounded outline outline-1 outline-[var(--accent-amber)]"
      />
    );
  }

  return (
    <>
      <div
        ref={el}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={format(value)}
        aria-disabled={disabled}
        data-midi-knob={midiId}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerEnter={() => show(value)}
        onPointerLeave={() => !drag.current && useHintStore.getState().clearHint()}
        onDoubleClick={reset}
        onKeyDown={onKeyDown}
        onContextMenu={(e) => {
          if (disabled) return;
          open(e, [
            { label: tr('Reset'), disabled: defaultValue === undefined, run: reset },
            { label: tr('Type exact value…'), run: startEdit },
            ...(onMidiLearn ? [{ label: tr('MIDI learn'), run: onMidiLearn }] : []),
          ]);
        }}
        style={{ width: size, height: size, touchAction: 'none' }}
        className={`nodrag nowheel relative inline-flex select-none rounded-full outline-none focus-visible:outline-solid focus-visible:outline-1 focus-visible:outline-[var(--accent-amber)] ${
          disabled ? 'opacity-40' : 'cursor-ns-resize'
        }`}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <path d={arc(c, c, r, START, START + SWEEP)} fill="none" stroke="var(--surface-well)" strokeWidth={3} strokeLinecap="round" />
          {Math.abs(angle - rest) > 0.5 && (
            <path d={arc(c, c, r, Math.min(rest, angle), Math.max(rest, angle))} fill="none" stroke="var(--accent-amber)" strokeWidth={3} strokeLinecap="round" />
          )}
          <circle cx={c} cy={c} r={r - 3} fill="var(--surface-3)" />
          <line x1={c} y1={c} x2={px} y2={py} stroke="var(--text-primary)" strokeWidth={2} strokeLinecap="round" />
        </svg>
        {midiId && (
          // MIDI CC messages drive tagged range inputs; this invisible one mirrors the knob
          <input
            type="range"
            data-midi-id={midiId}
            aria-hidden
            tabIndex={-1}
            min={log ? 0 : min}
            max={log ? 1 : max}
            step={log ? 0.005 : (step ?? (max - min) / 200)}
            value={log ? t : value}
            disabled={disabled}
            onChange={(e) => commit(log ? fromLog(Number(e.target.value), min, max) : Number(e.target.value))}
            className="absolute w-0 h-0 opacity-0 pointer-events-none"
          />
        )}
      </div>
      {menu}
    </>
  );
};
