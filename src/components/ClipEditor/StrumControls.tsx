import React from 'react';
import type { Strum } from '../../compiler/strum';
import { tr } from '../../i18n';

/** Direction and width of a strum that is being tried out. */
export const StrumControls: React.FC<{ value: Strum; onChange: (next: Strum) => void }> = ({ value, onChange }) => (
  <div role="group" aria-label={tr('Strum chords')} className="shrink-0 px-3 py-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-300">
    <select
      aria-label={tr('Strum direction')}
      value={value.direction}
      onChange={(e) => onChange({ ...value, direction: e.target.value as Strum['direction'] })}
      className="studio-well border border-white/12 rounded px-1.5 py-0.5 text-zinc-200 cursor-pointer focus:outline-none focus:border-amber-400/70"
    >
      {([['up', tr('Upwards')], ['down', tr('Downwards')], ['none', tr('No strum')]] as const).map(([id, label]) => (
        <option key={id} value={id} className="bg-[var(--surface-2)]">{label}</option>
      ))}
    </select>
    <label className="flex items-center gap-1.5">
      {tr('Width')}
      {/* in 1/64 notes */}
      <input
        type="range"
        min={1}
        max={8}
        value={value.gap * 4}
        disabled={value.direction === 'none'}
        aria-valuetext={`${value.gap * 4}/64`}
        onChange={(e) => onChange({ ...value, gap: Number(e.target.value) / 4 })}
        className="w-28 accent-amber-500 cursor-pointer"
      />
      <span className="w-9 font-mono tabular-nums">{value.gap * 4}/64</span>
    </label>
  </div>
);
