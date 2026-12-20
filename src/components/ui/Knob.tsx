import React, { useRef, useState } from 'react';
import { useContextMenu } from '../ContextMenu';
import { useHintStore } from '../../store/useHintStore';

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
  step,
  size = 28,
  disabled,
  onMidiLearn,
  midiId,
}) => {
  const drag = useRef<{ y: number; value: number } | null>(null);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const { open, menu } = useContextMenu();

  const show = (v: number, tone: 'default' | 'active' = 'default') =>
    useHintStore.getState().setHint({
      label,
      value: format(v),
      shortcut: 'Shift for fine steps, double-click to reset, right-click for the menu',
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
    d.value = dragValue(d.value, d.y - e.clientY, min, max, e.shiftKey);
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
    show(commit(value + dir * unit), 'active');
  };

  const startEdit = () => {
    setDraft(format(value).replace(/[^\d.+\-eE]/g, ''));
    setEditing(true);
  };
  const finishEdit = (apply: boolean) => {
    setEditing(false);
    const n = parseFloat(draft.replace(',', '.'));
    if (apply && Number.isFinite(n)) commit(n, true);
  };

  const t = max === min ? 0 : clampValue((value - min) / (max - min), 0, 1);
  const angle = START + SWEEP * t;
  const c = size / 2;
  const r = c - 3;
  const [px, py] = polar(c, c, r - 2, angle);

  if (editing) {
    return (
      <input
        autoFocus
        aria-label={`${label} exact value`}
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
            { label: 'Reset', disabled: defaultValue === undefined, run: reset },
            { label: 'Type exact value…', run: startEdit },
            ...(onMidiLearn ? [{ label: 'MIDI learn', run: onMidiLearn }] : []),
          ]);
        }}
        style={{ width: size, height: size, touchAction: 'none' }}
        className={`relative inline-flex select-none rounded-full outline-none focus-visible:outline focus-visible:outline-1 focus-visible:outline-[var(--accent-amber)] ${
          disabled ? 'opacity-40' : 'cursor-ns-resize'
        }`}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
          <path d={arc(c, c, r, START, START + SWEEP)} fill="none" stroke="var(--surface-well)" strokeWidth={3} strokeLinecap="round" />
          {t > 0 && (
            <path d={arc(c, c, r, START, angle)} fill="none" stroke="var(--accent-amber)" strokeWidth={3} strokeLinecap="round" />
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
            min={min}
            max={max}
            step={step ?? (max - min) / 200}
            value={value}
            disabled={disabled}
            onChange={(e) => commit(Number(e.target.value))}
            className="absolute w-0 h-0 opacity-0 pointer-events-none"
          />
        )}
      </div>
      {menu}
    </>
  );
};
