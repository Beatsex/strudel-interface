import React from 'react';
import { formatSeconds } from '../../engine/units';
import { tr } from '../../i18n';
import { useTooltips } from '../../tooltips';
import { MODULE_PARAMS, type ParamName } from '../../types/moduleParams';
import { LFO_SHAPES, type LfoShape, type NodeParamValues, type ParamMod, type PatchNodeType } from '../../types/project';
import { Knob } from '../ui/Knob';
import { LfoBadgeDisplay } from './visuals/LfoBadgeDisplay';

export interface ModContextValue {
  type: PatchNodeType;
  /** Owning module, so its sliders get a stable MIDI learn id. */
  nodeId: string;
  mods: Record<string, ParamMod>;
  /** The module's starting values: what a knob returns to on double-click. */
  defaults: NodeParamValues;
  setMod: (key: string, mod: ParamMod | undefined) => void;
  /** Parameters a wired LFO or Mod Envelope moves. */
  wired: string[];
  /** Wires a new LFO module to the knob, or takes it off again. */
  toggleLfo: (key: string) => void;
}

/** Lets any knob in a module attach an LFO without threading props through every row. */
export const ModContext = React.createContext<ModContextValue | null>(null);

const numInputClass =
  'nodrag nowheel w-full studio-well border border-white/10 rounded px-1 py-0.5 font-mono text-[10px] text-zinc-200 focus:outline-none focus:border-amber-400/70';

const LfoEditor: React.FC<{ mod: ParamMod; onChange: (mod: ParamMod) => void }> = ({ mod, onChange }) => (
  <div className="flex flex-col gap-1 pl-2">
    <LfoBadgeDisplay mod={mod} onChange={onChange} />
    <div className="grid grid-cols-4 gap-1">
    <select
      aria-label={tr('LFO shape')}
      value={mod.shape}
      onChange={(e) => onChange({ ...mod, shape: e.target.value as LfoShape })}
      className={numInputClass}
    >
      {LFO_SHAPES.map((sh) => (
        <option key={sh} value={sh} className="bg-[var(--surface-2)]">
          {sh}
        </option>
      ))}
    </select>
    <input
      aria-label={tr('LFO period in cycles')}
      title={tr('Period in cycles')}
      type="number"
      min={0.25}
      step={0.25}
      value={mod.rate}
      onChange={(e) => onChange({ ...mod, rate: Number(e.target.value) || 1 })}
      className={numInputClass}
    />
    <input
      aria-label={tr('LFO minimum')}
      title={tr('Minimum')}
      type="number"
      value={mod.min}
      onChange={(e) => onChange({ ...mod, min: Number(e.target.value) })}
      className={numInputClass}
    />
    <input
      aria-label={tr('LFO maximum')}
      title={tr('Maximum')}
      type="number"
      value={mod.max}
      onChange={(e) => onChange({ ...mod, max: Number(e.target.value) })}
      className={numInputClass}
    />
    </div>
  </div>
);

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** Param name; when set, the knob can be modulated by an LFO. */
  modKey?: ParamName;
  /** Param name of a control that no LFO can drive; its hint and reset value come from it. */
  param?: ParamName;
  /** Plain-language explanation shown on hover. */
  hint?: string;
  /** Show a rotary knob instead of the slider. */
  knob?: boolean;
  /** Knob only: even travel per octave, for frequencies. */
  log?: boolean;
  onChange: (next: number) => void;
}

/** A knob's value; click it to type an exact one. */
const ValueField: React.FC<{ label: string; value: number; min: number; max: number; text: string; onChange: (next: number) => void }> = ({
  label,
  value,
  min,
  max,
  text,
  onChange,
}) => {
  const [draft, setDraft] = React.useState<string | null>(null);
  const finish = (apply: boolean) => {
    const n = parseFloat((draft ?? '').replace(',', '.'));
    if (apply && Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
    setDraft(null);
  };
  if (draft === null) {
    return (
      <button
        type="button"
        aria-label={tr('{0}: {1}. Type an exact value', label, text)}
        title={tr('Click to type a value')}
        onClick={() => setDraft(String(value))}
        className="nodrag px-1 -my-0.5 py-0.5 rounded font-mono text-zinc-200 tabular-nums cursor-text hover:bg-white/10"
      >
        {text}
      </button>
    );
  }
  return (
    <input
      autoFocus
      aria-label={tr('{0} exact value', label)}
      value={draft}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true);
        if (e.key === 'Escape') finish(false);
        e.stopPropagation();
      }}
      className="nodrag w-14 -my-0.5 px-1 py-0.5 studio-well rounded font-mono text-right text-zinc-100 tabular-nums outline outline-1 outline-amber-400/70"
    />
  );
};

export const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  modKey,
  param = modKey,
  hint,
  knob,
  log,
  onChange,
}) => {
  const modCtx = React.useContext(ModContext);
  const showTips = useTooltips();
  const mod = modKey ? modCtx?.mods[modKey] : undefined;
  const wired = Boolean(modKey && modCtx?.wired.includes(modKey));
  const canMod = Boolean(modKey && modCtx);
  const resetTo = param ? (modCtx?.defaults[param] as number | undefined) : undefined;
  const help = hint ?? (param && modCtx ? tr(MODULE_PARAMS[modCtx.type][param]?.hint ?? '') : undefined);
  const valueText = (v: number) =>
    unit === 's' ? formatSeconds(v) : `${step < 1 ? v.toFixed(step < 0.05 ? 2 : 1) : Math.round(v)}${unit}`;

  return (
    <div
      className={knob ? 'grid grid-cols-[26px_1fr] items-center gap-x-2 gap-y-0.5' : 'flex flex-col gap-0.5'}
      title={showTips && help ? help.charAt(0).toUpperCase() + help.slice(1) : undefined}
    >
      <div className={`flex items-center justify-between text-[10px] ${knob ? 'col-start-2 row-start-1' : ''}`}>
        <span className="text-zinc-400">{label}</span>
        <span className="flex items-center gap-1">
          {mod ? (
            <span className="font-mono text-zinc-200 tabular-nums">
              {`${mod.shape} ${mod.min}–${mod.max}${unit === 's' ? ' s' : ''}`}
            </span>
          ) : (
            <ValueField label={label} value={value} min={min} max={max} text={valueText(value)} onChange={onChange} />
          )}
          {canMod && (
            <button
              type="button"
              aria-pressed={Boolean(mod) || wired}
              aria-label={tr('Modulate {0} with an LFO', label)}
              title={mod || wired ? tr('Remove LFO') : tr('Modulate with an LFO')}
              onClick={() => (mod ? modCtx!.setMod(modKey!, undefined) : modCtx!.toggleLfo(modKey!))}
              className={`nodrag relative after:absolute after:-inset-x-1.5 after:-top-1.5 after:-bottom-0.5 px-1 rounded font-mono text-[10px] leading-none py-0.5 cursor-pointer border ${
                mod || wired
                  ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                  : 'text-zinc-500 border-transparent hover:text-zinc-200'
              }`}
            >
              ~
            </button>
          )}
        </span>
      </div>
      {knob ? (
        <div className="col-start-1 row-start-1">
        <Knob
          label={label}
          value={value}
          min={min}
          max={max}
          step={step}
          size={26}
          disabled={Boolean(mod)}
          log={log}
          defaultValue={resetTo}
          format={valueText}
          midiId={modCtx ? `node:${modCtx.nodeId}:${modKey ?? label}` : undefined}
          onChange={(v) => onChange(Math.round(v * 1e4) / 1e4)}
        />
        </div>
      ) : (
        <input
          type="range"
          data-midi-id={modCtx ? `node:${modCtx.nodeId}:${modKey ?? label}` : undefined}
          min={min}
          max={max}
          step={step}
          value={value}
          disabled={Boolean(mod)}
          onChange={(e) => onChange(Number(e.target.value))}
          onDoubleClick={() => resetTo !== undefined && onChange(resetTo)}
          aria-label={label}
          aria-valuetext={valueText(value)}
          className={`nodrag nowheel studio-slider w-full ${mod ? 'opacity-40' : ''}`}
        />
      )}
      {mod && modKey && (
        <div className={knob ? 'col-span-2' : undefined}>
          <LfoEditor mod={mod} onChange={(next) => modCtx!.setMod(modKey, next)} />
        </div>
      )}
    </div>
  );
};

export function ChoiceRow<T extends string>({
  label,
  hint,
  value,
  options,
  names,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: readonly T[];
  names?: Partial<Record<T, string>>;
  onChange: (next: T) => void;
}) {
  const showTips = useTooltips();
  return (
    <label className="flex items-center justify-between gap-2" title={showTips ? hint : undefined}>
      <span className="text-[10px] text-zinc-400">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
        className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
      >
        {options.map((o) => (
          <option key={o} value={o} className="bg-[var(--surface-2)]">
            {names?.[o] ?? o}
          </option>
        ))}
      </select>
    </label>
  );
}

