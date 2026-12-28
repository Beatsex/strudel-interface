import React from 'react';
import type { Humanize } from '../../compiler/humanize';
import { tr } from '../../i18n';
import type { DrumLane } from '../../types/project';

/** The two sliders of a loudness change that is being tried out. */
export const HumanizeControls: React.FC<{ value: Humanize; lanes?: DrumLane[]; onChange: (next: Humanize) => void }> = ({ value, lanes, onChange }) => {
  const slider = (label: string, key: 'vary' | 'level', min: number) => (
    <label className="flex items-center gap-1.5">
      {label}
      <input
        type="range"
        min={min}
        max={50}
        value={Math.round(value[key] * 100)}
        onChange={(e) => onChange({ ...value, [key]: Number(e.target.value) / 100 })}
        className="w-28 accent-amber-500 cursor-pointer"
      />
      <span className="w-9 font-mono tabular-nums">{Math.round(value[key] * 100)}%</span>
    </label>
  );
  return (
    <div role="group" aria-label={tr('Humanize loudness')} className="shrink-0 px-3 py-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-zinc-300">
      {lanes && (
        <select
          aria-label={tr('Lane to change')}
          value={value.laneId ?? ''}
          onChange={(e) => onChange({ ...value, laneId: e.target.value || undefined })}
          className="studio-well border border-white/12 rounded px-1.5 py-0.5 text-zinc-200 cursor-pointer focus:outline-none focus:border-amber-400/70"
        >
          <option value="" className="bg-[var(--surface-2)]">{tr('All lanes')}</option>
          {lanes.map((l) => (
            <option key={l.id} value={l.id} className="bg-[var(--surface-2)]">{l.sound}</option>
          ))}
        </select>
      )}
      {slider(tr('Vary'), 'vary', 0)}
      {slider(tr('Raise or lower'), 'level', -50)}
      {!lanes && <span className="text-zinc-500">{value.noteIds?.size ? tr('Selected notes') : tr('All notes')}</span>}
    </div>
  );
};
