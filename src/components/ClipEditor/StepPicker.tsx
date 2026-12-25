import React from 'react';
import { NOTE_VALUES, noteValueLabel, resolutionOf, type NoteValue, type StepFeel } from '../../compiler/resolution';
import { hintProps } from '../../tooltips';
import { tr } from '../../i18n';

const FEELS: Array<{ id: StepFeel; label: string; hint: string }> = [
  { id: 'straight', label: 'Straight', hint: 'Even steps' },
  { id: 'dotted', label: 'Dotted', hint: 'One and a half times as long; the last step of the bar is cut short' },
  { id: 'triplet', label: 'Triplet', hint: 'Three steps in the time of two' },
];

const buttonClass = (active: boolean) =>
  `px-2 min-h-6 rounded text-[11px] font-mono font-semibold cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-default ${
    active ? 'bg-white/12 text-amber-300' : 'text-zinc-400 enabled:hover:text-zinc-200'
  }`;

interface StepPickerProps {
  value: NoteValue;
  feel: StepFeel;
  onPick: (value: NoteValue, feel: StepFeel) => void;
}

/** Step length from 1 bar to 1/64, straight, dotted or triplet. */
export const StepPicker: React.FC<StepPickerProps> = ({ value, feel, onPick }) => (
  <div className="flex flex-wrap items-center gap-2">
    <span className="text-[11px] font-semibold text-zinc-400">{tr('Step')}</span>
    <div role="group" aria-label={tr('Step length')} className="flex items-center studio-well rounded p-0.5">
      {NOTE_VALUES.map((v) => (
        <button
          key={v}
          type="button"
          aria-pressed={value === v}
          onClick={() => onPick(v, feel)}
          {...hintProps(tr('Step length {0}', tr(noteValueLabel(v))), { value: tr('{0} per bar', resolutionOf(v, feel).stepsPerBar) })}
          className={buttonClass(value === v)}
        >
          {tr(noteValueLabel(v))}
        </button>
      ))}
    </div>
    <div role="group" aria-label={tr('Step feel')} className="flex items-center studio-well rounded p-0.5">
      {FEELS.map((f) => (
        <button
          key={f.id}
          type="button"
          aria-pressed={feel === f.id}
          disabled={value === 1}
          onClick={() => onPick(value, f.id)}
          {...hintProps(tr('{0} steps', tr(f.label)), { shortcut: tr(f.hint) })}
          className={buttonClass(feel === f.id)}
        >
          {tr(f.label)}
        </button>
      ))}
    </div>
  </div>
);
