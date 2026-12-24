import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { AlertTriangle, Play, Power, X } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { SOURCE_TYPES } from '../../compiler/compileGraph';
import { formatMeterDb, meterUnit } from '../../engine/meterMath';
import { useTrackActivity, useTrackLevel } from '../../engine/useTrackTelemetry';
import { formatSeconds } from '../../engine/units';
import { useProjectStore } from '../../store/useProjectStore';
import { MODULE_PARAMS, type ParamName } from '../../types/moduleParams';
import { DELAY_SOUNDS, REVERB_SOUNDS, SYNTH_SOUNDS, firstToken, voiceControls, voiceLabel } from './instruments';
import { useTooltips } from '../../tooltips';
import { Knob } from '../ui/Knob';
import { FilterCurveDisplay } from './visuals/FilterCurveDisplay';
import { LfoBadgeDisplay } from './visuals/LfoBadgeDisplay';
import { OscillatorAdsrDisplay } from './visuals/OscillatorAdsrDisplay';
import { SoftClipperDisplay } from './visuals/SoftClipperDisplay';
import {
  DELAY_SYNCS,
  LFO_SHAPES,
  MOD_SHAPES,
  SHAPER_TYPES,
  NODE_TEMPLATES,
  type DelaySync,
  type LfoShape,
  type NodeCategory,
  type NodeParamValues,
  type ParamMod,
  type PatchNode,
  type PatchNodeType,
} from '../../types/project';
import { tr, trNodes } from '../../i18n';

export interface AudioNodeData extends Record<string, unknown> {
  trackId: string;
  trackName: string;
  trackColor: string;
  trackOrbit: number;
  patchNode: PatchNode;
  /** Effect controls this module overwrites from an earlier module. */
  overwrites?: string[];
}

const CATEGORY_ACCENTS: Record<NodeCategory, string> = {
  source: '#38bdf8',
  combine: '#94a3b8',
  transform: '#f59e0b',
  fx: '#34d399',
  output: '#fb923c',
};

const SYNTH_OPTIONS = [
  'sawtooth',
  'supersaw',
  'triangle',
  'square',
  'sine',
  'pulse',
  'user',
  'sbd',
  'white',
  'pink',
  'brown',
  'crackle',
  'zzfx',
  'z_sine',
  'z_sawtooth',
  'z_triangle',
  'z_square',
  'z_tan',
  'z_noise',
  'bytebeat',
  'goabd',
  'none',
];

/** General MIDI soundfonts from @strudel/soundfonts (loaded on first use). */
const SOUNDFONT_OPTIONS = [
  'gm_piano',
  'gm_epiano1',
  'gm_epiano2',
  'gm_harpsichord',
  'gm_clavinet',
  'gm_celesta',
  'gm_music_box',
  'gm_tubular_bells',
  'gm_kalimba',
  'gm_vibraphone',
  'gm_marimba',
  'gm_drawbar_organ',
  'gm_rock_organ',
  'gm_church_organ',
  'gm_acoustic_guitar_nylon',
  'gm_electric_guitar_clean',
  'gm_acoustic_bass',
  'gm_slap_bass_1',
  'gm_synth_bass_1',
  'gm_synth_bass_2',
  'gm_violin',
  'gm_string_ensemble_1',
  'gm_synth_strings_1',
  'gm_synth_strings_2',
  'gm_choir_aahs',
  'gm_synth_choir',
  'gm_synth_brass_1',
  'gm_synth_brass_2',
  'gm_trumpet',
  'gm_flute',
  'gm_pad_new_age',
  'gm_pad_warm',
  'gm_pad_poly',
  'gm_pad_choir',
  'gm_pad_bowed',
  'gm_pad_metallic',
  'gm_pad_halo',
  'gm_pad_sweep',
  'gm_lead_1_square',
  'gm_lead_2_sawtooth',
  'gm_lead_3_calliope',
  'gm_lead_4_chiff',
  'gm_lead_5_charang',
  'gm_lead_6_voice',
  'gm_lead_7_fifths',
  'gm_lead_8_bass_lead',
  'gm_fx_crystal',
  'gm_fx_atmosphere',
  'gm_fx_sci_fi',
  'gm_sitar',
  'gm_koto',
];

/** Single-cycle wavetables from tidalcycles/uzu-wavetables. */
const WAVETABLE_OPTIONS = ['wt_digital', 'wt_vgame'];

const VoiceOptions: React.FC<{ withNone?: boolean }> = ({ withNone = true }) => (
  <>
    <optgroup label={tr('Synths')} className="bg-[var(--surface-2)]">
      {SYNTH_OPTIONS.filter((w) => withNone || w !== 'none').map((w) => (
        <option key={w} value={w} className="bg-[var(--surface-2)]">
          {voiceLabel(w)}
        </option>
      ))}
    </optgroup>
    <optgroup label={tr('Soundfonts (GM)')} className="bg-[var(--surface-2)]">
      {SOUNDFONT_OPTIONS.map((w) => (
        <option key={w} value={w} className="bg-[var(--surface-2)]">
          {voiceLabel(w)}
        </option>
      ))}
    </optgroup>
    <optgroup label={tr('Wavetables')} className="bg-[var(--surface-2)]">
      {WAVETABLE_OPTIONS.map((w) => (
        <option key={w} value={w} className="bg-[var(--surface-2)]">
          {voiceLabel(w)}
        </option>
      ))}
    </optgroup>
  </>
);

/** Plays one note or hit of the module's current sound, so you can hear it without starting the transport. */
const PreviewButton: React.FC<{ onPreview: () => void }> = ({ onPreview }) => (
  <button
    type="button"
    onClick={onPreview}
    aria-label={tr('Preview sound')}
    title={tr('Preview sound')}
    className="nodrag shrink-0 p-1.5 rounded text-zinc-400 hover:text-amber-200 hover:bg-[var(--surface-3)] cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
  >
    <Play className="w-3 h-3" />
  </button>
);

const VOWELS = ['', 'a', 'e', 'i', 'o', 'u', '<a e i o>'];

interface ModContextValue {
  type: PatchNodeType;
  /** Owning module, so its sliders get a stable MIDI learn id. */
  nodeId: string;
  mods: Record<string, ParamMod>;
  /** The module's starting values: what a knob returns to on double-click. */
  defaults: NodeParamValues;
  setMod: (key: string, mod: ParamMod | undefined) => void;
}

/** Lets any knob in a module attach an LFO without threading props through every row. */
const ModContext = React.createContext<ModContextValue | null>(null);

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

const BANK_OPTIONS = [
  { label: 'Default / Built-in', value: '' },
  { label: 'Roland TR-909', value: 'RolandTR909' },
  { label: 'Roland TR-808', value: 'RolandTR808' },
  { label: 'Roland TR-707', value: 'RolandTR707' },
  { label: 'LinnDrum', value: 'LinnDrum' },
  { label: 'Akai Linn', value: 'AkaiLinn' },
];

const SCALE_ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const SCALE_MODES = ['minor', 'major', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'locrian', 'pentatonic', 'minor pentatonic', 'harmonic minor', 'melodic minor', 'blues', 'phrygian dominant', 'hirajoshi', 'whole tone', 'chromatic'];
const DELAY_SYNC_OPTIONS = ['free', ...Object.keys(DELAY_SYNCS)] as DelaySync[];

/** Where optional knobs rest when a module does not store them yet: what a reset returns to. */
const RESTING: NodeParamValues = {
  vibmod: 0, vib: 5, penv: 0, pdecay: 0.1, noise: 0, fmdecay: 0, fmsustain: 0, pw: 0.5, pwsweep: 0, pwrate: 1, beat: 0, scaleSteps: 0, damp: 15000, dampEnd: 1000, swell: 0.1, irBegin: 0, irSpeed: 1, repeats: 4, pingPong: 0, echoDark: 0, echoPitch: 0,
};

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

/** Menu that fills a module's values from a named starting point. */
const StartFrom: React.FC<{ sounds: { label: string; params: Partial<NodeParamValues> }[]; onPick: (params: Partial<NodeParamValues>) => void }> = ({ sounds, onPick }) => (
  <div className="flex items-center justify-between gap-2">
    <span className="text-[10px] text-zinc-400">{tr('Sound')}</span>
    <select
      aria-label={tr('Start from a sound')}
      value=""
      onChange={(e) => {
        const sound = sounds.find((s) => s.label === e.target.value);
        if (sound) onPick(sound.params);
      }}
      className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400/70"
    >
      <option value="" className="bg-[var(--surface-2)]">{tr('Start from…')}</option>
      {sounds.map((s) => (
        <option key={s.label} value={s.label} className="bg-[var(--surface-2)]">
          {s.label}
        </option>
      ))}
    </select>
  </div>
);

const SliderRow: React.FC<SliderRowProps> = ({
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
              aria-pressed={Boolean(mod)}
              aria-label={tr('Modulate {0} with an LFO', label)}
              title={mod ? tr('Remove LFO') : tr('Modulate with an LFO')}
              onClick={() =>
                modCtx!.setMod(
                  modKey!,
                  mod ? undefined : { shape: 'sine', rate: 4, min, max: value > min ? value : max },
                )
              }
              className={`nodrag relative after:absolute after:-inset-x-1.5 after:-top-1.5 after:-bottom-0.5 px-1 rounded font-mono text-[10px] leading-none py-0.5 cursor-pointer border ${
                mod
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

function ChoiceRow<T extends string>({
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

/** Its own component, so the moving level re-renders the meter and not every module in the patch. */
const TrackOutMeter: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { l, r } = useTrackLevel(trackId);
  const db = Math.max(l, r);
  return (
    <div className="flex items-center gap-2">
      <div className="h-2 flex-1 studio-well rounded-full overflow-hidden border border-transparent">
        <div
          className="h-full rounded-full"
          style={{ width: `${meterUnit(db) * 100}%`, backgroundColor: db >= 0 ? '#f87171' : color }}
        />
      </div>
      <span className="w-14 text-right text-[10px] font-mono text-zinc-300 tabular-nums">{formatMeterDb(db)} {tr('dB')}</span>
    </div>
  );
};

export const AudioModuleNode: React.FC<NodeProps> = ({ data, selected }) => {
  const {
    trackId,
    trackName,
    trackColor,
    trackOrbit,
    patchNode,
    overwrites,
  } = data as AudioNodeData;

  const trackActivity = useTrackActivity(trackId);
  const patternUnused = useProjectStore((s) => {
    const clips = s.project.tracks.find((t) => t.id === trackId)?.clips ?? [];
    return clips.length > 0 && clips.every((c) => c.mode === 'grid' || c.mode === 'code' || (c.mode === 'pattern' && Boolean(c.patternOverride.trim())));
  });

  const updateNodeParam = useProjectStore((s) => s.updateNodeParam);
  const toggleNodeBypass = useProjectStore((s) => s.toggleNodeBypass);
  const deleteNode = useProjectStore((s) => s.deleteNode);

  const tpl = NODE_TEMPLATES[patchNode.type];
  const accent = patchNode.type === 'trackOut' ? trackColor : CATEGORY_ACCENTS[tpl.category];
  const p = patchNode.params;
  const voice = patchNode.type === 'synthVoice' ? voiceControls(p.waveform ?? 'supersaw') : [];

  const setParam = (patch: Partial<NodeParamValues>, isStructural: boolean) => {
    updateNodeParam(trackId, patchNode.id, patch, isStructural);
  };

  /**
   * Smart zero-reeval helper: triggers structural re-eval ONLY when toggling a
   * conditionally-emitted param across its active threshold (e.g. 0 <-> non-zero),
   * while keeping smooth dragging 100% glitch-free via live ref().
   */
  const setConditionalNumeric = (
    key: keyof NodeParamValues,
    nextVal: number,
    threshold = 0.001,
  ) => {
    const prevVal = Number(p[key] ?? 0);
    const crossedThreshold =
      (Math.abs(prevVal) <= threshold && Math.abs(nextVal) > threshold) ||
      (Math.abs(prevVal) > threshold && Math.abs(nextVal) <= threshold);
    setParam({ [key]: nextVal }, crossedThreshold);
  };

  const modContext: ModContextValue = {
    type: patchNode.type,
    nodeId: patchNode.id,
    mods: p.mods ?? {},
    defaults: { ...RESTING, ...tpl.defaultParams },
    setMod: (key, mod) => {
      const next = { ...(p.mods ?? {}) };
      if (mod) next[key] = mod;
      else delete next[key];
      setParam({ mods: next }, true);
    },
  };

  return (
    <ModContext.Provider value={modContext}>
      <div
        className={`w-[228px] rounded-lg studio-module border text-zinc-200 transition-opacity ${
          selected ? 'border-white/60 ring-1 ring-white/40' : overwrites?.length ? 'border-amber-400/60' : 'border-white/10'
        } ${patchNode.bypassed ? 'opacity-50' : ''}`}
      >
        {/* Crisp 2px top hardware category bar */}
        <div
          className="h-[2px] w-full rounded-t-lg"
          style={{ backgroundColor: patchNode.bypassed ? '#52525b' : accent }}
        />

        {/* Input Handle */}
        {tpl.hasInput && (
          <Handle
            type="target"
            position={Position.Left}
            style={{ backgroundColor: accent }}
            className="!-left-1.5"
          />
        )}

        {/* Module Header */}
        <div className="px-2.5 py-0.5 border-b border-white/10 flex items-center justify-between gap-1.5 bg-white/[0.02]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="w-2 h-2 rounded-full shrink-0 transition-colors"
              style={{
                backgroundColor: patchNode.bypassed
                  ? '#3f3f46'
                  : trackActivity > 0.15
                    ? accent
                    : `${accent}aa`,
              }}
            />
            <span className="text-[11px] font-semibold text-zinc-100 truncate">
              {tr(patchNode.label)}
            </span>
          </div>

          <div className="flex items-center gap-0.5 shrink-0">
            <span className="text-[10px] text-zinc-400">
              {tr(tpl.category)}
            </span>
            {patchNode.type !== 'trackOut' && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleNodeBypass(trackId, patchNode.id);
                  }}
                  aria-label={patchNode.bypassed ? tr('Enable module') : tr('Bypass module')}
                  title={patchNode.bypassed ? tr('Enable module') : tr('Bypass module')}
                  className={`nodrag p-1.5 rounded transition-colors cursor-pointer ${
                    patchNode.bypassed
                      ? 'text-zinc-500 hover:text-zinc-300'
                      : 'text-emerald-400 hover:bg-emerald-500/15'
                  }`}
                >
                  <Power className="w-3 h-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNode(trackId, patchNode.id);
                  }}
                  aria-label={tr('Remove module')}
                  title={tr('Remove module')}
                  className="nodrag p-1.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
                >
                  <X className="w-3 h-3" />
                </button>
              </>
            )}
          </div>
        </div>

        {overwrites && overwrites.length > 0 && (
          <div role="note" className="mx-2.5 mt-2 px-2 py-1.5 rounded bg-amber-500/10 text-[10px] leading-snug text-amber-200 flex gap-1.5">
            <AlertTriangle className="w-3 h-3 shrink-0 mt-px" aria-hidden />
            <span>
              {tr(
                'Replaces {0} from an earlier module. Strudel runs each effect once per note in a fixed order, so the same effect twice does not stack.',
                overwrites.map((c) => `.${c}()`).join(', '),
              )}
            </span>
          </div>
        )}

        {/* Module Body */}
        <div className="p-2.5 flex flex-col gap-2 text-xs">
          {patternUnused && SOURCE_TYPES.has(patchNode.type) && (
            <p className="text-[10px] leading-snug text-amber-200/90">
              {tr('No clip plays this pattern: they all have their own steps. Sound and effects still apply.')}
            </p>
          )}
          {patchNode.type === 'notePattern' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">{tr('Mini-Notation Notes')}</label>
                <input
                  type="text"
                  value={p.pattern ?? ''}
                  onChange={(e) => setParam({ pattern: e.target.value }, true)}
                  aria-label={tr('Mini-Notation Notes')}
                  placeholder={tr('c3 eb3 g3 bb3')}
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">{tr('Voice')}</span>
                <select
                  aria-label={tr('Voice')}
                                    value={p.synth ?? 'sawtooth'}
                  onChange={(e) => setParam({ synth: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <VoiceOptions />
                </select>
                <PreviewButton
                  onPreview={() =>
                    void strudelEngine.audition({
                      kind: 'melodic',
                      token: firstToken(p.pattern ?? '') || 'c3',
                      synth: p.synth,
                      orbit: trackOrbit,
                    })
                  }
                />
              </div>
            </>
          )}

          {patchNode.type === 'drumPattern' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">{tr('Drum / Sample Pattern')}</label>
                <input
                  type="text"
                  value={p.pattern ?? ''}
                  onChange={(e) => setParam({ pattern: e.target.value }, true)}
                  aria-label={tr('Drum / Sample Pattern')}
                  placeholder={tr('bd ~ sd [hh*2]')}
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">{tr('Bank')}</span>
                <select
                  aria-label={tr('Drum bank')}
                                    value={p.bank ?? ''}
                  onChange={(e) => setParam({ bank: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {BANK_OPTIONS.map((b) => (
                    <option key={b.value} value={b.value} className="bg-[var(--surface-2)]">
                      {tr(b.label)}
                    </option>
                  ))}
                </select>
                <PreviewButton
                  onPreview={() =>
                    void strudelEngine.audition({
                      kind: 'drums',
                      token: firstToken(p.pattern ?? '') || 'bd',
                      bank: p.bank,
                      orbit: trackOrbit,
                    })
                  }
                />
              </div>
            </>
          )}

          {patchNode.type === 'synthVoice' && (
            <>
              <OscillatorAdsrDisplay waveform={p.waveform ?? 'sawtooth'} pulseWidth={p.pw} />
              <StartFrom sounds={SYNTH_SOUNDS} onPick={(params) => setParam(params, true)} />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">{tr('Waveform')}</span>
                <select
                  aria-label={tr('Waveform')}
                                    value={p.waveform ?? 'supersaw'}
                  onChange={(e) => setParam({ waveform: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <VoiceOptions withNone={false} />
                </select>
                <PreviewButton
                  onPreview={() =>
                    void strudelEngine.audition({
                      kind: 'melodic',
                      token: 'c3',
                      synth: p.waveform ?? 'supersaw',
                      extra: { detune: p.detune, fmi: p.fm, fmh: p.fmh, unison: p.unison, spread: p.spread },
                      orbit: trackOrbit,
                    })
                  }
                />
              </div>
              {voice.includes('unison') && (
              <SliderRow
                modKey="detune"
                label={tr('Detune')}
                hint={tr('Spreads the voices apart in pitch for a thicker, wider sound')}
                value={p.detune ?? 0}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setConditionalNumeric('detune', v)}
              />
              )}
              {voice.includes('fm') && (
              <SliderRow
                modKey="fm"
                label={tr('FM amount')}
                hint={tr('Frequency modulation: adds metallic, bell-like overtones. 0 is off')}
                value={p.fm ?? 0}
                min={0}
                max={12}
                step={0.1}
                onChange={(v) => setConditionalNumeric('fm', v)}
              />
              )}
              {voice.includes('fm') && (
              <SliderRow
                modKey="fmh"
                label={tr('FM Ratio')}
                hint={tr('Modulator pitch relative to the note. Whole numbers sound musical, odd values sound clangy')}
                value={p.fmh ?? 2}
                min={0.5}
                max={8}
                step={0.1}
                onChange={(v) => setParam({ fmh: v }, false)}
              />
              )}
              {voice.includes('unison') && (
                <>
                  <SliderRow param="unison"
                    label={tr('Unison Voices')}
                    hint={tr('How many stacked oscillators play each note')}
                    value={p.unison ?? 5}
                    min={1}
                    max={16}
                    step={1}
                    onChange={(v) => setParam({ unison: v }, true)}
                  />
                  <SliderRow
                modKey="spread"
                    label={tr('Stereo Spread')}
                    hint={tr('How far the unison voices are panned left and right')}
                    value={p.spread ?? 0.6}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => setParam({ spread: v }, false)}
                  />
                </>
              )}
              {voice.includes('partials') && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-zinc-400">{tr('Partials (harmonic levels)')}</label>
                  <input
                    type="text"
                    value={p.partials ?? ''}
                    onChange={(e) => setParam({ partials: e.target.value }, true)}
                    aria-label={tr('Partials (harmonic levels)')}
                    placeholder="1 0.5 0.33 0.25"
                    className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                  />
                </div>
              )}
              {voice.includes('beat') && (
                <SliderRow param="beat" label={tr('Formula')} hint={tr('Which built-in bytebeat formula plays')} value={p.beat ?? 0} min={0} max={14} step={1} onChange={(v) => setParam({ beat: v }, true)} />
              )}
              {voice.includes('pulse') && (
                <>
                  <SliderRow modKey="pw" label={tr('Pulse width')} hint={tr('0.5 is a square wave; smaller or larger sounds thinner and nasal')} value={p.pw ?? 0.5} min={0.05} max={0.95} step={0.01} onChange={(v) => setParam({ pw: v }, false)} />
                  <SliderRow modKey="pwsweep" label={tr('PWM depth')} hint={tr('How far the pulse width moves on its own; 0 is off')} value={p.pwsweep ?? 0} min={0} max={0.45} step={0.01} onChange={(v) => setConditionalNumeric('pwsweep', v)} />
                  {(p.pwsweep ?? 0) > 0.001 && (
                    <SliderRow modKey="pwrate" label={tr('PWM rate')} unit=" Hz" hint={tr('How fast the pulse width moves')} value={p.pwrate ?? 1} min={0.05} max={10} step={0.05} onChange={(v) => setParam({ pwrate: v }, false)} />
                  )}
                </>
              )}
              {voice.some((c) => c === 'vibrato' || c === 'pitch') && <details className="nodrag group">
                <summary className="text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer select-none py-0.5">
                  {[voice.includes('vibrato') && 'Vibrato', voice.includes('pitch') && tr('pitch'), voice.includes('noise') && tr('noise'), voice.includes('fm') && tr('FM envelope')]
                    .filter(Boolean)
                    .join(', ')
                    .replace(/^./, (c) => c.toUpperCase())}
                </summary>
                <div className="flex flex-col gap-2 pt-1.5">
                  {voice.includes('vibrato') && <SliderRow modKey="vibmod" label={tr('Vibrato depth')} unit=" st" hint={tr('How far the pitch wobbles, in semitones; 0 is off')} value={p.vibmod ?? 0} min={0} max={2} step={0.05} onChange={(v) => setConditionalNumeric('vibmod', v)} />}
                  {voice.includes('vibrato') && <SliderRow modKey="vib" label={tr('Vibrato rate')} unit=" Hz" hint={tr('How fast the pitch wobbles')} value={p.vib ?? 5} min={0.5} max={12} step={0.1} onChange={(v) => setParam({ vib: v }, false)} />}
                  {voice.includes('pitch') && <SliderRow modKey="penv" label={tr('Pitch drop')} unit=" st" hint={tr('Each note starts this many semitones off and glides to pitch: positive for kicks and zaps, negative to slide up; 0 is off')} value={p.penv ?? 0} min={-24} max={24} step={1} onChange={(v) => setConditionalNumeric('penv', v, 0.01)} />}
                  {voice.includes('pitch') && <SliderRow modKey="pdecay" label={tr('Pitch glide')} unit="s" hint={tr('How long the glide to pitch takes')} value={p.pdecay ?? 0.1} min={0.01} max={1} step={0.01} onChange={(v) => setParam({ pdecay: v }, false)} />}
                  {voice.includes('noise') && <SliderRow modKey="noise" label={tr('Noise')} hint={tr('Mixes white noise into the oscillator for breath or grit; 0 is off')} value={p.noise ?? 0} min={0} max={1} step={0.02} onChange={(v) => setConditionalNumeric('noise', v)} />}
                  {voice.includes('fm') && <SliderRow modKey="fmdecay" label={tr('FM decay')} unit="s" hint={tr('FM brightness fades over this time, for plucks and bells; 0 keeps it steady. Needs FM amount above 0')} value={p.fmdecay ?? 0} min={0} max={2} step={0.01} onChange={(v) => setConditionalNumeric('fmdecay', v)} />}
                  {voice.includes('fm') && <SliderRow modKey="fmsustain" label={tr('FM sustain')} hint={tr('Where FM brightness settles after the decay, 0..1')} value={p.fmsustain ?? 0} min={0} max={1} step={0.02} onChange={(v) => setParam({ fmsustain: v }, false)} />}
                </div>
              </details>}
            </>
          )}

          {patchNode.type === 'rawCode' && (
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-amber-300/90">{tr('Strudel Expression')}</label>
              <textarea
                rows={3}
                aria-label={tr('Strudel Expression')}
                value={p.code ?? ''}
                onChange={(e) => setParam({ code: e.target.value }, true)}
                spellCheck={false}
                className="nodrag nowheel w-full studio-well border border-white/10 rounded p-1.5 font-mono text-[10px] leading-relaxed text-amber-200 focus:outline-none focus:border-amber-400/70 resize-y"
              />
            </div>
          )}

          {patchNode.type === 'stack' && (
            <div className="text-[10px] text-zinc-400 leading-snug">
              {trNodes(
                'Connect multiple sources or chains into this input to layer them in parallel with {0}.',
                <code className="text-zinc-200">stack()</code>,
              )}
            </div>
          )}

          {patchNode.type === 'speed' && (
            <>
              <div className="grid grid-cols-2 gap-1 studio-well p-0.5 rounded border border-transparent">
                {(['fast', 'slow'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    aria-pressed={(p.speedMode ?? 'fast') === m}
                    onClick={() => setParam({ speedMode: m }, true)}
                    className={`nodrag py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      (p.speedMode ?? 'fast') === m
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    .{m}()
                  </button>
                ))}
              </div>
              <SliderRow
                modKey="factor"
                label={tr('Factor')}
                value={p.factor ?? 2}
                min={0.25}
                max={8}
                step={0.25}
                unit="x"
                onChange={(v) => setParam({ factor: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'euclid' && (
            <>
              <SliderRow param="pulses"
                label={tr('Pulses')}
                value={p.pulses ?? 5}
                min={1}
                max={16}
                step={1}
                onChange={(v) => setParam({ pulses: v, steps: Math.max(v, p.steps ?? 8) }, true)}
              />
              <SliderRow param="steps"
                label={tr('Steps')}
                value={p.steps ?? 8}
                min={Math.max(1, p.pulses ?? 1)}
                max={16}
                step={1}
                onChange={(v) => setParam({ steps: v }, true)}
              />
              <SliderRow param="rotation"
                label={tr('Rotation')}
                value={p.rotation ?? 0}
                min={0}
                max={15}
                step={1}
                onChange={(v) => setParam({ rotation: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'scale' && (
            <>
              <div className="flex items-center gap-1.5">
                <select
                  aria-label={tr('Scale root')}
                  value={p.root ?? 'C'}
                  onChange={(e) => setParam({ root: e.target.value }, true)}
                  className="nodrag nowheel w-16 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {SCALE_ROOTS.map((r) => (
                    <option key={r} value={r} className="bg-[var(--surface-2)]">
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={tr('Scale mode')}
                  value={p.scaleMode ?? 'minor'}
                  onChange={(e) => setParam({ scaleMode: e.target.value }, true)}
                  className="nodrag nowheel flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {SCALE_MODES.map((m) => (
                    <option key={m} value={m} className="bg-[var(--surface-2)]">
                      {m}
                    </option>
                  ))}
                </select>
              </div>
              <SliderRow
                modKey="transpose"
                label={tr('Transpose')}
                value={p.transpose ?? 0}
                min={-24}
                max={24}
                step={1}
                unit=" st"
                onChange={(v) => setConditionalNumeric('transpose', v, 0.5)}
              />
              <SliderRow param="scaleSteps"
                label={tr('Scale Steps')}
                value={p.scaleSteps ?? 0}
                min={-7}
                max={7}
                step={1}
                onChange={(v) => setParam({ scaleSteps: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'groove' && (
            <>
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['reverse', 'REV', 'Reverse'],
                    ['palindrome', 'PALI', 'Palindrome: forwards, then backwards'],
                    ['juxRev', 'JUX', 'Jux: reversed in the right channel'],
                  ] as const
                ).map(([key, label, name]) => (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={Boolean(p[key])}
                    aria-label={tr(name)}
                    title={tr(name)}
                    onClick={() => setParam({ [key]: !p[key] }, true)}
                    className={`nodrag py-1 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                      p[key]
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                        : 'studio-well text-zinc-400 border-transparent hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <SliderRow
                modKey="degrade"
                label={tr('Degrade')}
                value={p.degrade ?? 0}
                min={0}
                max={0.9}
                step={0.05}
                onChange={(v) => setConditionalNumeric('degrade', v)}
              />
            </>
          )}

          {patchNode.type === 'rawChain' && (
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-amber-300/90">{tr('Chained Methods')}</label>
              <input
                type="text"
                value={p.chain ?? ''}
                onChange={(e) => setParam({ chain: e.target.value }, true)}
                aria-label={tr('Chained Methods')}
                placeholder={tr('every(4, rev)')}
                className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[10px] text-amber-200 focus:outline-none focus:border-amber-400/70"
              />
            </div>
          )}

          {patchNode.type === 'filter' && (
            <>
              <FilterCurveDisplay
                kind={p.filterType ?? 'lpf'}
                cutoff={p.cutoff ?? 1400}
                resonance={p.resonance ?? 2}
                model={p.ftype ?? (p.ladder ? 'ladder' : '12db')}
                envDepth={p.envDepth ?? 0}
                onChange={(cutoff, resonance) => setParam({ cutoff, resonance }, false)}
              />
              <div className="grid grid-cols-3 gap-1 studio-well p-0.5 rounded border border-transparent">
                {(['lpf', 'hpf', 'bpf'] as const).map((ft) => (
                  <button
                    key={ft}
                    type="button"
                    aria-pressed={(p.filterType ?? 'lpf') === ft}
                    onClick={() => setParam({ filterType: ft }, true)}
                    className={`nodrag py-0.5 rounded text-[10px] font-mono cursor-pointer ${
                      (p.filterType ?? 'lpf') === ft
                        ? 'bg-emerald-500/20 text-emerald-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {ft}
                  </button>
                ))}
              </div>
              <SliderRow
                knob
                log
                modKey="cutoff"
                label={tr('Cutoff')}
                value={p.cutoff ?? 1400}
                min={60}
                max={8000}
                step={20}
                unit=" Hz"
                onChange={(v) => setParam({ cutoff: v }, false)}
              />
              <SliderRow
                knob
                modKey="resonance"
                label={tr('Resonance')}
                value={p.resonance ?? 2}
                min={0}
                max={15}
                step={0.2}
                onChange={(v) => setParam({ resonance: v }, false)}
              />
              <SliderRow
                knob
                modKey="envDepth"
                label={tr('Env Depth')}
                value={p.envDepth ?? 0}
                min={-6}
                max={8}
                step={0.25}
                onChange={(v) => setConditionalNumeric('envDepth', v, 0.05)}
              />
              <ChoiceRow
                label={tr('Model')}
                hint={tr(MODULE_PARAMS.filter.ftype?.hint ?? '')}
                value={p.ftype ?? (p.ladder ? 'ladder' : '12db')}
                options={(p.filterType ?? 'lpf') === 'lpf' ? ['12db', '24db', 'ladder'] : ['12db', '24db']}
                names={{ '12db': '12 dB', '24db': '24 dB', ladder: 'Ladder (acid)' }}
                onChange={(v) => setParam({ ftype: v, ladder: undefined }, true)}
              />
            </>
          )}

          {patchNode.type === 'timeWindow' && (
            <>
              <SliderRow param="zoomStart"
                label={tr('Zoom start')}
                hint={tr('Play only part of each cycle, stretched to fill it (.zoom)')}
                value={p.zoomStart ?? 0}
                min={0}
                max={0.95}
                step={0.05}
                onChange={(v) => setParam({ zoomStart: Math.min(v, (p.zoomEnd ?? 1) - 0.05) }, true)}
              />
              <SliderRow param="zoomEnd"
                label={tr('Zoom end')}
                hint={tr('Play only part of each cycle, stretched to fill it (.zoom)')}
                value={p.zoomEnd ?? 1}
                min={0.05}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ zoomEnd: Math.max(v, (p.zoomStart ?? 0) + 0.05) }, true)}
              />
              <SliderRow param="fastGap"
                label={tr('Squeeze')}
                hint={tr('Play the pattern faster and leave the rest of the cycle silent (.fastGap). 1 is off')}
                value={p.fastGap ?? 1}
                min={1}
                max={4}
                step={0.25}
                unit="x"
                onChange={(v) => setParam({ fastGap: v }, true)}
              />
              <SliderRow param="ribbonCycles"
                label={tr('Loop length')}
                hint={tr('Cut a window out of the running pattern and loop it, like a tape loop (.ribbon). 0 is off')}
                value={p.ribbonCycles ?? 0}
                min={0}
                max={4}
                step={0.25}
                unit=" cyc"
                onChange={(v) => setParam({ ribbonCycles: v }, true)}
              />
              {(p.ribbonCycles ?? 0) > 0 && (
                <SliderRow param="ribbonOffset"
                  label={tr('Loop start')}
                  hint={tr('Which cycle the loop window starts at')}
                  value={p.ribbonOffset ?? 0}
                  min={0}
                  max={16}
                  step={0.25}
                  unit=" cyc"
                  onChange={(v) => setParam({ ribbonOffset: v }, true)}
                />
              )}
              <SliderRow param="segments"
                label={tr('Steps')}
                hint={tr('Sample the pattern into this many even steps per cycle, e.g. to turn an LFO into a stepped sequence (.segment). 0 is off')}
                value={p.segments ?? 0}
                min={0}
                max={32}
                step={1}
                onChange={(v) => setParam({ segments: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'envelope' && (
            <>
              <OscillatorAdsrDisplay
                adsr={{ attack: p.attack ?? 0.01, decay: p.decay ?? 0.2, sustain: p.sustain ?? 0.5, release: p.release ?? 0.2 }}
              />
              <SliderRow
                knob
                modKey="attack"
                label={tr('Attack')}
                value={p.attack ?? 0.01}
                min={0.002}
                max={1.5}
                step={0.01}
                unit="s"
                onChange={(v) => setParam({ attack: v }, false)}
              />
              <SliderRow
                knob
                modKey="decay"
                label={tr('Decay')}
                value={p.decay ?? 0.2}
                min={0.01}
                max={1.5}
                step={0.01}
                unit="s"
                onChange={(v) => setParam({ decay: v }, false)}
              />
              <SliderRow
                knob
                modKey="sustain"
                label={tr('Sustain')}
                value={p.sustain ?? 0.5}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ sustain: v }, false)}
              />
              <SliderRow
                knob
                modKey="release"
                label={tr('Release')}
                value={p.release ?? 0.2}
                min={0.01}
                max={2}
                step={0.02}
                unit="s"
                onChange={(v) => setParam({ release: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'delay' && (
            <>
              <StartFrom sounds={DELAY_SOUNDS} onPick={(params) => setParam(params, true)} />
              <ChoiceRow
                label={tr('Mode')}
                hint={tr('Send echoes the finished sound. Repeats plays every echo as a note of its own, so it can move, darken and change pitch.')}
                value={p.delayMode ?? 'send'}
                options={['send', 'repeats']}
                names={{ send: tr('Send'), repeats: tr('Repeats') }}
                // Repeats have no length in seconds
                onChange={(v) => setParam(v === 'repeats' && (p.delaySync ?? 'free') === 'free' ? { delayMode: v, delaySync: '1/8.' } : { delayMode: v }, true)}
              />
              <SliderRow
                knob
                modKey="amount"
                label={tr('Mix')}
                value={p.amount ?? 0.35}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ amount: v }, false)}
              />
              <ChoiceRow
                label={tr('Length')}
                hint={tr(MODULE_PARAMS.delay.delaySync?.hint ?? '')}
                value={p.delaySync ?? 'free'}
                options={p.delayMode === 'repeats' ? DELAY_SYNC_OPTIONS.filter((o) => o !== 'free') : DELAY_SYNC_OPTIONS}
                names={{ free: 'free (seconds)' }}
                onChange={(v) => setParam({ delaySync: v }, true)}
              />
              {p.delayMode !== 'repeats' && (p.delaySync ?? 'free') === 'free' && (
                <SliderRow
                  knob
                  modKey="time"
                  label={tr('Time')}
                  value={p.time ?? 0.25}
                  min={0.04}
                  max={1}
                  step={0.02}
                  unit="s"
                  onChange={(v) => setParam({ time: v }, false)}
                />
              )}
              <SliderRow
                knob
                modKey="feedback"
                label={tr('Feedback')}
                value={p.feedback ?? 0.45}
                min={0}
                max={0.88}
                step={0.02}
                onChange={(v) => setParam({ feedback: v }, false)}
              />
              {p.delayMode === 'repeats' && (
                <>
                  <SliderRow
                    knob
                    param="repeats"
                    label={tr('Repeats')}
                    value={p.repeats ?? 4}
                    min={1}
                    max={8}
                    step={1}
                    onChange={(v) => setParam({ repeats: v }, true)}
                  />
                  <SliderRow
                    knob
                    param="pingPong"
                    label={tr('Ping-pong')}
                    value={p.pingPong ?? 0}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam({ pingPong: v }, true)}
                  />
                  <SliderRow
                    knob
                    param="echoDark"
                    label={tr('Darken')}
                    value={p.echoDark ?? 0}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(v) => setParam({ echoDark: v }, true)}
                  />
                  <SliderRow
                    knob
                    param="echoPitch"
                    label={tr('Pitch')}
                    value={p.echoPitch ?? 0}
                    min={-12}
                    max={12}
                    step={1}
                    unit=" st"
                    onChange={(v) => setParam({ echoPitch: v }, true)}
                  />
                </>
              )}
            </>
          )}

          {patchNode.type === 'reverb' && (
            <>
              <StartFrom sounds={REVERB_SOUNDS} onPick={(params) => setParam(params, true)} />
              <SliderRow
                knob
                modKey="amount"
                label={tr('Room Mix')}
                value={p.amount ?? 0.3}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ amount: v }, false)}
              />
              <SliderRow
                knob
                modKey="size"
                label={tr('Size')}
                value={p.size ?? 2.5}
                min={0.2}
                max={8}
                step={0.2}
                onChange={(v) => setParam({ size: v }, false)}
              />
              {p.irSound?.trim() ? (
                <>
                  <SliderRow
                    knob
                    param="irBegin"
                    label={tr('Start')}
                    value={p.irBegin ?? 0}
                    min={0}
                    max={0.95}
                    step={0.05}
                    onChange={(v) => setParam({ irBegin: v }, true)}
                  />
                  <SliderRow
                    knob
                    param="irSpeed"
                    label={tr('Speed')}
                    value={p.irSpeed ?? 1}
                    min={1}
                    max={4}
                    step={0.1}
                    onChange={(v) => setParam({ irSpeed: v }, true)}
                  />
                  <button
                    type="button"
                    aria-pressed={Boolean(p.irReverse)}
                    onClick={() => setParam({ irReverse: !p.irReverse }, true)}
                    className={`nodrag py-1 rounded text-[10px] font-semibold border cursor-pointer ${
                      p.irReverse
                        ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
                        : 'studio-well text-zinc-400 border-transparent hover:text-zinc-200'
                    }`}
                  >
                    {tr('Reverse')}
                  </button>
                </>
              ) : (
                <>
                  <SliderRow
                    knob
                    log
                    modKey="damp"
                    label={tr('Damping')}
                    value={p.damp ?? 15000}
                    min={500}
                    max={15000}
                    step={100}
                    unit=" Hz"
                    onChange={(v) => setParam({ damp: v }, v < 14999 !== (p.damp ?? 15000) < 14999)}
                  />
                  <SliderRow
                    knob
                    log
                    param="dampEnd"
                    label={tr('Tail tone')}
                    value={p.dampEnd ?? 1000}
                    min={100}
                    max={15000}
                    step={100}
                    unit=" Hz"
                    onChange={(v) => setParam({ dampEnd: v }, true)}
                  />
                  <SliderRow
                    knob
                    param="swell"
                    label={tr('Swell')}
                    value={p.swell ?? 0.1}
                    min={0}
                    max={3}
                    step={0.05}
                    unit="s"
                    onChange={(v) => setParam({ swell: v }, true)}
                  />
                </>
              )}
              <label className="flex items-center justify-between gap-2" title={tr('Any sample can shape the room instead: type its name from the sample list. Empty uses the computed room.')}>
                <span className="text-[10px] text-zinc-400 shrink-0">{tr('Room sound')}</span>
                <input
                  type="text"
                  value={p.irSound ?? ''}
                  placeholder="rolandtr909_cr"
                  spellCheck={false}
                  onChange={(e) => setParam({ irSound: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                />
              </label>
            </>
          )}

          {patchNode.type === 'drive' && (
            <>
              <SoftClipperDisplay distort={p.distort ?? 0.2} />
              <SliderRow
                knob
                modKey="distort"
                label={tr('Distort')}
                value={p.distort ?? 0.2}
                min={0}
                max={4}
                step={0.05}
                onChange={(v) => setConditionalNumeric('distort', v, 0.01)}
              />
              <SliderRow
                knob
                modKey="crush"
                label={tr('Bitcrush')}
                value={p.crush ?? 0}
                min={0}
                max={16}
                step={1}
                onChange={(v) => setConditionalNumeric('crush', v, 0.99)}
              />
              <SliderRow
                knob
                modKey="phaser"
                label={tr('Phaser')}
                value={p.phaser ?? 0}
                min={0}
                max={8}
                step={0.2}
                onChange={(v) => setConditionalNumeric('phaser', v, 0.05)}
              />
            </>
          )}

          {patchNode.type === 'chordPattern' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">{tr('Chord Progression')}</label>
                <input
                  type="text"
                  value={p.progression ?? ''}
                  onChange={(e) => setParam({ progression: e.target.value }, true)}
                  aria-label={tr('Chord Progression')}
                  placeholder={tr('<Cm9 Fm9 G7b9 Cm9>')}
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="grid grid-cols-2 gap-1 studio-well p-0.5 rounded border border-transparent">
                {(
                  [
                    ['voicing', 'Voicings'],
                    ['root', 'Root Bass'],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={(p.chordOutput ?? 'voicing') === val}
                    onClick={() => setParam({ chordOutput: val }, true)}
                    className={`nodrag py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                      (p.chordOutput ?? 'voicing') === val
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {tr(label)}
                  </button>
                ))}
              </div>
              {(p.chordOutput ?? 'voicing') === 'voicing' ? (
                <div className="grid grid-cols-2 gap-1">
                  <input
                    type="text"
                    aria-label={tr('Voicing anchor note')}
                    title={tr('Anchor note the voicing is aligned to')}
                    value={p.anchor ?? ''}
                    onChange={(e) => setParam({ anchor: e.target.value }, true)}
                    placeholder="c4"
                    className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                  />
                  <select
                    aria-label={tr('Voicing mode')}
                    value={p.voicingMode ?? 'above'}
                    onChange={(e) => setParam({ voicingMode: e.target.value as NodeParamValues['voicingMode'] }, true)}
                    className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                  >
                    <option value="above" className="bg-[var(--surface-2)]">{tr('above')}</option>
                    <option value="below" className="bg-[var(--surface-2)]">{tr('below')}</option>
                    <option value="duck" className="bg-[var(--surface-2)]">{tr('duck')}</option>
                    <option value="root" className="bg-[var(--surface-2)]">{tr('root')}</option>
                  </select>
                </div>
              ) : (
                <SliderRow param="rootOctave"
                  label={tr('Root Octave')}
                  value={p.rootOctave ?? 2}
                  min={0}
                  max={5}
                  step={1}
                  onChange={(v) => setParam({ rootOctave: v }, true)}
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">{tr('Voice')}</span>
                <select
                  aria-label={tr('Voice')}
                                    value={p.synth ?? 'supersaw'}
                  onChange={(e) => setParam({ synth: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <VoiceOptions />
                </select>
                <PreviewButton
                  onPreview={() =>
                    void strudelEngine.audition({
                      kind: 'melodic',
                      token: p.anchor?.trim() || 'c4',
                      synth: p.synth ?? 'supersaw',
                      orbit: trackOrbit,
                    })
                  }
                />
              </div>
            </>
          )}

          {patchNode.type === 'variation' && (
            <>
              <SliderRow param="offShift"
                label={tr('Off (echo shift)')}
                value={p.offShift ?? 0}
                min={0}
                max={0.5}
                step={0.0625}
                onChange={(v) => setParam({ offShift: v }, true)}
              />
              {(p.offShift ?? 0) > 0 && (
                <SliderRow param="offInterval"
                  label={tr('Off Interval')}
                  value={p.offInterval ?? 12}
                  min={-12}
                  max={24}
                  step={1}
                  unit=" st"
                  onChange={(v) => setParam({ offInterval: v }, true)}
                />
              )}
              <SliderRow param="ply"
                label={tr('Ply')}
                value={p.ply ?? 1}
                min={1}
                max={4}
                step={1}
                unit="x"
                onChange={(v) => setParam({ ply: v }, true)}
              />
              <SliderRow param="iter"
                label={tr('Iter')}
                value={p.iter ?? 1}
                min={1}
                max={8}
                step={1}
                onChange={(v) => setParam({ iter: v }, true)}
              />
              <SliderRow
                modKey="swing"
                label={tr('Swing')}
                value={p.swing ?? 0}
                min={0}
                max={0.33}
                step={0.01}
                onChange={(v) => setConditionalNumeric('swing', v)}
              />
              <div className="grid grid-cols-2 gap-1">
                <select
                  aria-label={tr('Condition')}
                  value={p.condition ?? 'none'}
                  onChange={(e) => setParam({ condition: e.target.value as NodeParamValues['condition'] }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <option value="none" className="bg-[var(--surface-2)]">{tr('no condition')}</option>
                  <option value="every" className="bg-[var(--surface-2)]">{tr('every N')}</option>
                  <option value="sometimes" className="bg-[var(--surface-2)]">{tr('sometimes')}</option>
                  <option value="often" className="bg-[var(--surface-2)]">{tr('often')}</option>
                  <option value="rarely" className="bg-[var(--surface-2)]">{tr('rarely')}</option>
                </select>
                <select
                  aria-label={tr('Action')}
                  value={p.action ?? 'rev'}
                  onChange={(e) => setParam({ action: e.target.value as NodeParamValues['action'] }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <option value="rev" className="bg-[var(--surface-2)]">{tr('rev')}</option>
                  <option value="fast2" className="bg-[var(--surface-2)]">{tr('fast(2)')}</option>
                  <option value="octave" className="bg-[var(--surface-2)]">{tr('+octave')}</option>
                  <option value="ply2" className="bg-[var(--surface-2)]">{tr('ply(2)')}</option>
                  <option value="jux" className="bg-[var(--surface-2)]">{tr('jux(rev)')}</option>
                </select>
              </div>
              {p.condition === 'every' && (
                <SliderRow param="conditionN"
                  label={tr('Every N Cycles')}
                  value={p.conditionN ?? 4}
                  min={2}
                  max={16}
                  step={1}
                  onChange={(v) => setParam({ conditionN: v }, true)}
                />
              )}
            </>
          )}

          {patchNode.type === 'structMask' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">{tr('Struct (rhythm)')}</label>
                <input
                  type="text"
                  value={p.structPattern ?? ''}
                  onChange={(e) => setParam({ structPattern: e.target.value }, true)}
                  aria-label={tr('Struct (rhythm)')}
                  placeholder="x ~ x x ~ x ~ ~"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">{tr('Mask (1 = play, 0 = mute)')}</label>
                <input
                  type="text"
                  value={p.maskPattern ?? ''}
                  onChange={(e) => setParam({ maskPattern: e.target.value }, true)}
                  aria-label={tr('Mask (1 = play, 0 = mute)')}
                  placeholder="<1 [0 1]>"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
            </>
          )}

          {patchNode.type === 'sampler' && (
            <>
              <SliderRow
                modKey="begin"
                label={tr('Begin')}
                value={p.begin ?? 0}
                min={0}
                max={0.95}
                step={0.01}
                onChange={(v) => setConditionalNumeric('begin', v)}
              />
              <SliderRow
                modKey="end"
                label={tr('End')}
                value={p.end ?? 1}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(v) => setParam({ end: v }, (v < 0.999) !== ((p.end ?? 1) < 0.999))}
              />
              <SliderRow
                modKey="speed"
                label={tr('Speed')}
                value={p.speed ?? 1}
                min={-2}
                max={4}
                step={0.05}
                unit="x"
                onChange={(v) => setParam({ speed: v }, false)}
              />
              <SliderRow param="cutGroup"
                label={tr('Choke Group (cut)')}
                value={p.cutGroup ?? 0}
                min={0}
                max={8}
                step={1}
                onChange={(v) => setParam({ cutGroup: v }, true)}
              />
              <SliderRow param="chop"
                label={tr('Chop')}
                value={p.chop ?? 1}
                min={1}
                max={32}
                step={1}
                onChange={(v) => setParam({ chop: v }, true)}
              />
              <SliderRow param="sliceCount"
                label={tr('Slices')}
                value={p.sliceCount ?? 0}
                min={0}
                max={32}
                step={1}
                onChange={(v) => setParam({ sliceCount: v }, true)}
              />
              {(p.sliceCount ?? 0) > 1 && (
                <input
                  type="text"
                  aria-label={tr('Slice order pattern')}
                  value={p.slicePattern ?? ''}
                  onChange={(e) => setParam({ slicePattern: e.target.value }, true)}
                  placeholder="0 1 <2 3> 1"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              )}
              <button
                type="button"
                aria-pressed={Boolean(p.loop)}
                onClick={() => setParam({ loop: !p.loop }, true)}
                className={`nodrag py-1 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                  p.loop
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'studio-well text-zinc-400 border-transparent hover:text-zinc-200'
                }`}
              >
                {tr('Loop sample')}
              </button>
            </>
          )}

          {patchNode.type === 'color' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400">{tr('Vowel')}</span>
                <select
                  aria-label={tr('Vowel')}
                  value={p.vowel ?? ''}
                  onChange={(e) => setParam({ vowel: e.target.value }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {VOWELS.map((v) => (
                    <option key={v} value={v} className="bg-[var(--surface-2)]">
                      {v || tr('off')}
                    </option>
                  ))}
                </select>
              </div>
              <SoftClipperDisplay
                shape={p.shape ?? 0}
                compressorThreshold={p.compressor ? -20 : undefined}
              />
              <SliderRow
                knob
                modKey="shape"
                label={tr('Shape')}
                value={p.shape ?? 0}
                min={0}
                max={0.95}
                step={0.01}
                onChange={(v) => setConditionalNumeric('shape', v, 0.01)}
              />
              <SliderRow
                knob
                modKey="coarse"
                label={tr('Coarse')}
                value={p.coarse ?? 0}
                min={0}
                max={32}
                step={1}
                onChange={(v) => setConditionalNumeric('coarse', v, 0.99)}
              />
              <SliderRow
                knob
                modKey="tremolo"
                label={tr('Tremolo Rate')}
                value={p.tremolo ?? 0}
                min={0}
                max={16}
                step={0.25}
                onChange={(v) => setConditionalNumeric('tremolo', v, 0.01)}
              />
              {(p.tremolo ?? 0) > 0.01 && (
                <SliderRow
                knob
                modKey="tremoloDepth"
                  label={tr('Tremolo Depth')}
                  value={p.tremoloDepth ?? 0.5}
                  min={0}
                  max={1}
                  step={0.02}
                  onChange={(v) => setParam({ tremoloDepth: v }, false)}
                />
              )}
              <button
                type="button"
                aria-pressed={Boolean(p.compressor)}
                onClick={() => setParam({ compressor: !p.compressor }, true)}
                className={`nodrag py-1 rounded text-[10px] font-mono font-semibold border cursor-pointer ${
                  p.compressor
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40'
                    : 'studio-well text-zinc-400 border-transparent hover:text-zinc-200'
                }`}
              >
                {tr('Compressor')}
              </button>
            </>
          )}

          {patchNode.type === 'ott' && (
            <>
              <SliderRow param="ottDepth"
                knob
                label={tr('Depth')}
                hint={tr('How hard it squashes: quiet parts come up, loud parts go down. 0 is off')}
                value={p.ottDepth ?? 0.5}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ ottDepth: v }, true)}
              />
              <SliderRow param="ottTime"
                knob
                label={tr('Time')}
                hint={tr('Attack and release: low is tight and punchy, high is smooth and pumping')}
                value={p.ottTime ?? 0.5}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ ottTime: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'phaser' && (
            <>
              <SliderRow
                knob
                modKey="phaserRate"
                label={tr('Rate')}
                value={p.phaserRate ?? 0.5}
                min={0.05}
                max={8}
                step={0.05}
                unit=" Hz"
                onChange={(v) => setParam({ phaserRate: v }, false)}
              />
              <SliderRow
                knob
                modKey="phaserDepth"
                label={tr('Depth')}
                value={p.phaserDepth ?? 0.75}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ phaserDepth: v }, false)}
              />
              <SliderRow
               knob
                log
                modKey="phaserCenter"
                label={tr('Center')}
                value={p.phaserCenter ?? 1000}
                min={200}
                max={5000}
                step={50}
                unit=" Hz"
                onChange={(v) => setParam({ phaserCenter: v }, false)}
              />
              <SliderRow
                knob
                modKey="phaserSweep"
                label={tr('Sweep')}
                value={p.phaserSweep ?? 2000}
                min={0}
                max={4000}
                step={50}
                hint={tr('How far the notch travels around the center')}
                onChange={(v) => setParam({ phaserSweep: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'gate' && (
            <>
              <SliderRow param="gateRate"
                knob
                label={tr('Pulses per cycle')}
                value={p.gateRate ?? 16}
                min={1}
                max={32}
                step={1}
                onChange={(v) => setParam({ gateRate: v }, true)}
              />
              <SliderRow
                knob
                modKey="gateDepth"
                label={tr('Depth')}
                value={p.gateDepth ?? 1}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ gateDepth: v }, false)}
              />
              <ChoiceRow label={tr('Shape')} value={p.gateShape ?? 'square'} options={MOD_SHAPES} onChange={(v) => setParam({ gateShape: v }, true)} />
              <SliderRow
                knob
                modKey="gateSkew"
                label={tr('Open')}
                value={p.gateSkew ?? 0.5}
                min={0.05}
                max={0.95}
                step={0.05}
                hint={tr('How long each pulse stays open; square and tri only')}
                onChange={(v) => setParam({ gateSkew: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'shaper' && (
            <>
              <ChoiceRow label={tr('Curve')} value={p.shaperType ?? 'fold'} options={SHAPER_TYPES} onChange={(v) => setParam({ shaperType: v }, true)} />
              <SliderRow
                knob
                modKey="shaperDrive"
                label={tr('Drive')}
                value={p.shaperDrive ?? 1.5}
                min={0}
                max={6}
                step={0.1}
                onChange={(v) => setParam({ shaperDrive: v }, false)}
              />
              <SliderRow
                knob
                modKey="shaperLevel"
                label={tr('Level')}
                value={p.shaperLevel ?? 0.6}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ shaperLevel: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'wobble' && (
            <>
              <SliderRow
                knob
                modKey="wobbleRate"
                label={tr('Sweeps per cycle')}
                value={p.wobbleRate ?? 4}
                min={0.25}
                max={32}
                step={0.25}
                onChange={(v) => setParam({ wobbleRate: v }, false)}
              />
              <SliderRow
                knob
                modKey="wobbleDepth"
                label={tr('Depth')}
                value={p.wobbleDepth ?? 2}
                min={0}
                max={8}
                step={0.1}
                onChange={(v) => setParam({ wobbleDepth: v }, false)}
              />
              <SliderRow
               knob
                log
                modKey="wobbleCutoff"
                label={tr('Cutoff')}
                value={p.wobbleCutoff ?? 600}
                min={60}
                max={8000}
                step={20}
                unit=" Hz"
                onChange={(v) => setParam({ wobbleCutoff: v }, false)}
              />
              <SliderRow
                knob
                modKey="wobbleResonance"
                label={tr('Resonance')}
                value={p.wobbleResonance ?? 6}
                min={0}
                max={15}
                step={0.2}
                onChange={(v) => setParam({ wobbleResonance: v }, false)}
              />
              <ChoiceRow label={tr('Shape')} value={p.wobbleShape ?? 'tri'} options={MOD_SHAPES} onChange={(v) => setParam({ wobbleShape: v }, true)} />
            </>
          )}

          {patchNode.type === 'transient' && (
            <>
              <SliderRow param="transAttack"
                knob
                label={tr('Punch')}
                value={p.transAttack ?? 0.5}
                min={-1}
                max={1}
                step={0.05}
                hint={tr('Right makes the start of each note hit harder, left softens it')}
                onChange={(v) => setParam({ transAttack: v }, true)}
              />
              <SliderRow param="transSustain"
                knob
                label={tr('Tail')}
                value={p.transSustain ?? 0}
                min={-1}
                max={1}
                step={0.05}
                hint={tr('Right brings up the tail of each note, left tightens it')}
                onChange={(v) => setParam({ transSustain: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'pitchShift' && (
            <>
              <SliderRow param="shift"
                knob
                label={tr('Shift')}
                value={p.shift ?? 12}
                min={-24}
                max={24}
                step={1}
                unit=" st"
                onChange={(v) => setParam({ shift: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'djFilter' && (
            <>
              <SliderRow
                knob
                modKey="djf"
                label={tr('Low-pass / high-pass')}
                value={p.djf ?? 0.5}
                min={0}
                max={1}
                step={0.01}
                hint={tr('0.5 is off. Filters everything on this track, echoes and reverb included')}
                onChange={(v) => setParam({ djf: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'duck' && (
            <>
              <SliderRow param="duckTarget"
                knob
                label={tr('Duck Orbit')}
                value={p.duckTarget ?? 2}
                min={1}
                max={12}
                step={1}
                onChange={(v) => setParam({ duckTarget: v }, true)}
              />
              <SliderRow
                knob
                modKey="duckDepth"
                label={tr('Depth')}
                value={p.duckDepth ?? 0.8}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ duckDepth: v }, false)}
              />
              <SliderRow
                knob
                modKey="duckAttack"
                label={tr('Release')}
                value={p.duckAttack ?? 0.15}
                min={0.01}
                max={1}
                step={0.01}
                unit="s"
                onChange={(v) => setParam({ duckAttack: v }, false)}
              />
              <span className="text-[10px] text-zinc-400 leading-snug">
                {tr('Every hit on this track pulls down the level of everything on that orbit.')}
              </span>
            </>
          )}

          {patchNode.type === 'trackOut' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-zinc-100 truncate">{trackName}</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded studio-well border border-transparent text-zinc-300 tabular-nums">
                  {tr('Orbit')} {trackOrbit}
                </span>
              </div>
              <TrackOutMeter trackId={trackId} color={trackColor} />
              <span className="text-[10px] text-zinc-400">
                {tr('Mix gain, pan & mute controlled live in Mixer')}
              </span>
            </div>
          )}
        </div>

        {/* Output Handle */}
        {tpl.hasOutput && (
          <Handle
            type="source"
            position={Position.Right}
            style={{ backgroundColor: accent }}
            className="!-right-1.5"
          />
        )}
      </div>
    </ModContext.Provider>
  );
};
