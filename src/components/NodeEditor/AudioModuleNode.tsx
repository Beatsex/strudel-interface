import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { AlertTriangle, Play, Power, X } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTrackTelemetry } from '../../engine/useTrackTelemetry';
import { formatSeconds, gainToFader } from '../../engine/units';
import { useProjectStore } from '../../store/useProjectStore';
import { SYNTH_SOUNDS, firstToken, voiceLabel } from './instruments';
import { useTooltips } from '../../tooltips';
import { Knob } from '../ui/Knob';
import { FilterCurveDisplay } from './visuals/FilterCurveDisplay';
import { LfoBadgeDisplay } from './visuals/LfoBadgeDisplay';
import { OscillatorAdsrDisplay } from './visuals/OscillatorAdsrDisplay';
import { SoftClipperDisplay } from './visuals/SoftClipperDisplay';
import {
  LFO_SHAPES,
  NODE_TEMPLATES,
  type LfoShape,
  type NodeCategory,
  type NodeParamValues,
  type ParamMod,
  type PatchNode,
} from '../../types/project';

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
  'none',
];

/** General MIDI soundfonts from @strudel/soundfonts (loaded on first use). */
const SOUNDFONT_OPTIONS = [
  'gm_piano',
  'gm_epiano1',
  'gm_electric_piano_1',
  'gm_vibraphone',
  'gm_marimba',
  'gm_drawbar_organ',
  'gm_acoustic_guitar_nylon',
  'gm_electric_guitar_clean',
  'gm_acoustic_bass',
  'gm_synth_bass_1',
  'gm_violin',
  'gm_string_ensemble_1',
  'gm_choir_aahs',
  'gm_trumpet',
  'gm_flute',
  'gm_pad_warm',
  'gm_lead_2_sawtooth',
];

/** Single-cycle wavetables from tidalcycles/uzu-wavetables. */
const WAVETABLE_OPTIONS = ['wt_digital', 'wt_vgame'];

const VoiceOptions: React.FC<{ withNone?: boolean }> = ({ withNone = true }) => (
  <>
    <optgroup label="Synths" className="bg-[var(--surface-2)]">
      {SYNTH_OPTIONS.filter((w) => withNone || w !== 'none').map((w) => (
        <option key={w} value={w} className="bg-[var(--surface-2)]">
          {voiceLabel(w)}
        </option>
      ))}
    </optgroup>
    <optgroup label="Soundfonts (GM)" className="bg-[var(--surface-2)]">
      {SOUNDFONT_OPTIONS.map((w) => (
        <option key={w} value={w} className="bg-[var(--surface-2)]">
          {voiceLabel(w)}
        </option>
      ))}
    </optgroup>
    <optgroup label="Wavetables" className="bg-[var(--surface-2)]">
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
    aria-label="Preview sound"
    title="Preview sound"
    className="nodrag shrink-0 p-1 rounded text-zinc-400 hover:text-amber-200 hover:bg-[var(--surface-3)] cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
  >
    <Play className="w-3 h-3" />
  </button>
);

const VOWELS = ['', 'a', 'e', 'i', 'o', 'u', '<a e i o>'];

interface ModContextValue {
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
  'nodrag nowheel w-full studio-well border border-transparent rounded px-1 py-0.5 font-mono text-[10px] text-zinc-200 focus:outline-none focus:border-amber-400/70';

const LfoEditor: React.FC<{ mod: ParamMod; onChange: (mod: ParamMod) => void }> = ({ mod, onChange }) => (
  <div className="flex flex-col gap-1 pl-2">
    <LfoBadgeDisplay mod={mod} onChange={onChange} />
    <div className="grid grid-cols-4 gap-1">
    <select
      aria-label="LFO shape"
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
      aria-label="LFO period in cycles"
      title="Period in cycles"
      type="number"
      min={0.25}
      step={0.25}
      value={mod.rate}
      onChange={(e) => onChange({ ...mod, rate: Number(e.target.value) || 1 })}
      className={numInputClass}
    />
    <input
      aria-label="LFO minimum"
      title="Minimum"
      type="number"
      value={mod.min}
      onChange={(e) => onChange({ ...mod, min: Number(e.target.value) })}
      className={numInputClass}
    />
    <input
      aria-label="LFO maximum"
      title="Maximum"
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
const SCALE_MODES = ['minor', 'major', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'pentatonic'];

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  /** Param name; when set, the knob can be modulated by an LFO. */
  modKey?: string;
  /** Plain-language explanation shown on hover. */
  hint?: string;
  /** Show a rotary knob instead of the slider. */
  knob?: boolean;
  onChange: (next: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  modKey,
  hint,
  knob,
  onChange,
}) => {
  const modCtx = React.useContext(ModContext);
  const showTips = useTooltips();
  const mod = modKey ? modCtx?.mods[modKey] : undefined;
  const canMod = Boolean(modKey && modCtx);
  const valueText = (v: number) =>
    unit === 's' ? formatSeconds(v) : `${step < 1 ? v.toFixed(step < 0.05 ? 2 : 1) : Math.round(v)}${unit}`;

  return (
    <div
      className={knob ? 'grid grid-cols-[26px_1fr] items-center gap-x-2 gap-y-0.5' : 'flex flex-col gap-0.5'}
      title={showTips ? hint : undefined}
    >
      <div className={`flex items-center justify-between text-[10px] ${knob ? 'col-start-2 row-start-1' : ''}`}>
        <span className="text-zinc-400">{label}</span>
        <span className="flex items-center gap-1">
          <span className="font-mono text-zinc-200 tabular-nums">
            {mod ? `${mod.shape} ${mod.min}–${mod.max}${unit === 's' ? ' s' : ''}` : valueText(value)}
          </span>
          {canMod && (
            <button
              type="button"
              aria-pressed={Boolean(mod)}
              title={mod ? 'Remove LFO' : 'Modulate with an LFO'}
              onClick={() =>
                modCtx!.setMod(
                  modKey!,
                  mod ? undefined : { shape: 'sine', rate: 4, min, max: value > min ? value : max },
                )
              }
              className={`nodrag px-1 rounded font-mono text-[10px] leading-none py-0.5 cursor-pointer border ${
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
          defaultValue={modKey ? (modCtx?.defaults[modKey as keyof NodeParamValues] as number | undefined) : undefined}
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
          aria-label={label}
          aria-valuetext={unit === 's' ? formatSeconds(value) : undefined}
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

export const AudioModuleNode: React.FC<NodeProps> = ({ data, selected }) => {
  const {
    trackId,
    trackName,
    trackColor,
    trackOrbit,
    patchNode,
    overwrites,
  } = data as AudioNodeData;
  const showTips = useTooltips();

  const { level: trackLevel, activity: trackActivity } = useTrackTelemetry(trackId);

  const updateNodeParam = useProjectStore((s) => s.updateNodeParam);
  const toggleNodeBypass = useProjectStore((s) => s.toggleNodeBypass);
  const deleteNode = useProjectStore((s) => s.deleteNode);

  const tpl = NODE_TEMPLATES[patchNode.type];
  const accent = patchNode.type === 'trackOut' ? trackColor : CATEGORY_ACCENTS[tpl.category];
  const p = patchNode.params;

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
    nodeId: patchNode.id,
    mods: p.mods ?? {},
    defaults: tpl.defaultParams,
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
          selected ? 'border-white/45' : overwrites?.length ? 'border-amber-400/60' : 'border-transparent'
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
        <div className="px-2.5 py-1.5 border-b border-transparent flex items-center justify-between gap-1.5 bg-white/[0.02]">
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
              {patchNode.label}
            </span>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <span className="text-[10px] text-zinc-400">
              {tpl.category}
            </span>
            {patchNode.type !== 'trackOut' && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggleNodeBypass(trackId, patchNode.id);
                  }}
                  title={patchNode.bypassed ? 'Enable module' : 'Bypass module'}
                  className={`nodrag p-0.5 rounded transition-colors cursor-pointer ${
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
                  title="Remove module"
                  className="nodrag p-0.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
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
              Replaces {overwrites.map((c) => `.${c}()`).join(', ')} from an earlier module. Strudel runs each effect
              once per note in a fixed order, so the same effect twice does not stack.
            </span>
          </div>
        )}

        {/* Module Body */}
        <div className="p-2.5 flex flex-col gap-2 text-xs">
          {patchNode.type === 'notePattern' && (
            <>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">Mini-Notation Notes</label>
                <input
                  type="text"
                  value={p.pattern ?? ''}
                  onChange={(e) => setParam({ pattern: e.target.value }, true)}
                  aria-label="Mini-Notation Notes"
                  placeholder="c3 eb3 g3 bb3"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">Voice</span>
                <select
                  aria-label="Voice"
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
                <label className="text-[10px] text-zinc-400">Drum / Sample Pattern</label>
                <input
                  type="text"
                  value={p.pattern ?? ''}
                  onChange={(e) => setParam({ pattern: e.target.value }, true)}
                  aria-label="Drum / Sample Pattern"
                  placeholder="bd ~ sd [hh*2]"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">Bank</span>
                <select
                  aria-label="Drum bank"
                                    value={p.bank ?? ''}
                  onChange={(e) => setParam({ bank: e.target.value }, true)}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {BANK_OPTIONS.map((b) => (
                    <option key={b.value} value={b.value} className="bg-[var(--surface-2)]">
                      {b.label}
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
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400">Sound</span>
                <select
                  aria-label="Start from a sound"
                                    value=""
                  onChange={(e) => {
                    const sound = SYNTH_SOUNDS.find((s) => s.label === e.target.value);
                    if (sound) setParam(sound.params, true);
                  }}
                  className="nodrag nowheel min-w-0 flex-1 studio-well border border-transparent rounded px-1.5 py-0.5 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <option value="" className="bg-[var(--surface-2)]">Start from…</option>
                  {SYNTH_SOUNDS.map((s) => (
                    <option key={s.label} value={s.label} className="bg-[var(--surface-2)]">
                      {s.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">Waveform</span>
                <select
                  aria-label="Waveform"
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
              {/^(supersaw$|wt_)/.test(p.waveform ?? 'supersaw') && (
              <SliderRow
                modKey="detune"
                label="Detune"
                hint="Spreads the voices apart in pitch for a thicker, wider sound"
                value={p.detune ?? 0}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setConditionalNumeric('detune', v)}
              />
              )}
              <SliderRow
                modKey="fm"
                label="FM amount"
                hint="Frequency modulation: adds metallic, bell-like overtones. 0 is off"
                value={p.fm ?? 0}
                min={0}
                max={12}
                step={0.1}
                onChange={(v) => setConditionalNumeric('fm', v)}
              />
              <SliderRow
                modKey="fmh"
                label="FM Ratio"
                hint="Modulator pitch relative to the note. Whole numbers sound musical, odd values sound clangy"
                value={p.fmh ?? 2}
                min={0.5}
                max={8}
                step={0.1}
                onChange={(v) => setParam({ fmh: v }, false)}
              />
              {(p.waveform ?? 'supersaw') === 'supersaw' && (
                <>
                  <SliderRow
                    label="Unison Voices"
                    hint="How many stacked oscillators play each note"
                    value={p.unison ?? 5}
                    min={1}
                    max={16}
                    step={1}
                    onChange={(v) => setParam({ unison: v }, true)}
                  />
                  <SliderRow
                modKey="spread"
                    label="Stereo Spread"
                    hint="How far the unison voices are panned left and right"
                    value={p.spread ?? 0.6}
                    min={0}
                    max={1}
                    step={0.02}
                    onChange={(v) => setParam({ spread: v }, false)}
                  />
                </>
              )}
              {['sawtooth', 'square', 'triangle', 'user'].includes(p.waveform ?? 'supersaw') && (
                <div className="flex flex-col gap-1">
                  <label className="text-[10px] text-zinc-400">Partials (harmonic levels)</label>
                  <input
                    type="text"
                    value={p.partials ?? ''}
                    onChange={(e) => setParam({ partials: e.target.value }, true)}
                    aria-label="Partials (harmonic levels)"
                    placeholder="1 0.5 0.33 0.25"
                    className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                  />
                </div>
              )}
              {(p.waveform ?? 'supersaw') === 'pulse' && (
                <>
                  <SliderRow modKey="pw" label="Pulse width" hint="0.5 is a square wave; smaller or larger sounds thinner and nasal" value={p.pw ?? 0.5} min={0.05} max={0.95} step={0.01} onChange={(v) => setParam({ pw: v }, false)} />
                  <SliderRow modKey="pwsweep" label="PWM depth" hint="How far the pulse width moves on its own; 0 is off" value={p.pwsweep ?? 0} min={0} max={0.45} step={0.01} onChange={(v) => setConditionalNumeric('pwsweep', v)} />
                  {(p.pwsweep ?? 0) > 0.001 && (
                    <SliderRow modKey="pwrate" label="PWM rate" unit=" Hz" hint="How fast the pulse width moves" value={p.pwrate ?? 1} min={0.05} max={10} step={0.05} onChange={(v) => setParam({ pwrate: v }, false)} />
                  )}
                </>
              )}
              <details className="nodrag group">
                <summary className="text-[10px] text-zinc-400 hover:text-zinc-200 cursor-pointer select-none py-0.5">
                  Vibrato, pitch, noise, FM envelope
                </summary>
                <div className="flex flex-col gap-2 pt-1.5">
                  <SliderRow modKey="vibmod" label="Vibrato depth" unit=" st" hint="How far the pitch wobbles, in semitones; 0 is off" value={p.vibmod ?? 0} min={0} max={2} step={0.05} onChange={(v) => setConditionalNumeric('vibmod', v)} />
                  <SliderRow modKey="vib" label="Vibrato rate" unit=" Hz" hint="How fast the pitch wobbles" value={p.vib ?? 5} min={0.5} max={12} step={0.1} onChange={(v) => setParam({ vib: v }, false)} />
                  <SliderRow modKey="penv" label="Pitch drop" unit=" st" hint="Each note starts this many semitones off and glides to pitch: positive for kicks and zaps, negative to slide up; 0 is off" value={p.penv ?? 0} min={-24} max={24} step={1} onChange={(v) => setConditionalNumeric('penv', v, 0.01)} />
                  <SliderRow modKey="pdecay" label="Pitch glide" unit="s" hint="How long the glide to pitch takes" value={p.pdecay ?? 0.1} min={0.01} max={1} step={0.01} onChange={(v) => setParam({ pdecay: v }, false)} />
                  {['sine', 'sawtooth', 'square', 'triangle', 'user'].includes(p.waveform ?? 'supersaw') && (
                  <SliderRow modKey="noise" label="Noise" hint="Mixes white noise into the oscillator for breath or grit; 0 is off" value={p.noise ?? 0} min={0} max={1} step={0.02} onChange={(v) => setConditionalNumeric('noise', v)} />
                  )}
                  <SliderRow modKey="fmdecay" label="FM decay" unit="s" hint="FM brightness fades over this time, for plucks and bells; 0 keeps it steady. Needs FM amount above 0" value={p.fmdecay ?? 0} min={0} max={2} step={0.01} onChange={(v) => setConditionalNumeric('fmdecay', v)} />
                  <SliderRow modKey="fmsustain" label="FM sustain" hint="Where FM brightness settles after the decay, 0..1" value={p.fmsustain ?? 0} min={0} max={1} step={0.02} onChange={(v) => setParam({ fmsustain: v }, false)} />
                </div>
              </details>
            </>
          )}

          {patchNode.type === 'rawCode' && (
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-amber-300/90">Strudel Expression</label>
              <textarea
                rows={3}
                value={p.code ?? ''}
                onChange={(e) => setParam({ code: e.target.value }, true)}
                spellCheck={false}
                className="nodrag nowheel w-full studio-well border border-white/12 rounded p-1.5 font-mono text-[10px] leading-relaxed text-amber-200 focus:outline-none focus:border-amber-400/70 resize-y"
              />
            </div>
          )}

          {patchNode.type === 'stack' && (
            <div className="text-[10px] text-zinc-400 leading-snug">
              Connect multiple sources or chains into this input to layer them in parallel with{' '}
              <code className="text-zinc-200">stack()</code>.
            </div>
          )}

          {patchNode.type === 'speed' && (
            <>
              <div className="grid grid-cols-2 gap-1 studio-well p-0.5 rounded border border-transparent">
                {(['fast', 'slow'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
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
                label="Factor"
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
              <SliderRow
                label="Pulses"
                value={p.pulses ?? 5}
                min={1}
                max={16}
                step={1}
                onChange={(v) => setParam({ pulses: v, steps: Math.max(v, p.steps ?? 8) }, true)}
              />
              <SliderRow
                label="Steps"
                value={p.steps ?? 8}
                min={Math.max(1, p.pulses ?? 1)}
                max={16}
                step={1}
                onChange={(v) => setParam({ steps: v }, true)}
              />
              <SliderRow
                label="Rotation"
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
                  value={p.root ?? 'C'}
                  onChange={(e) => setParam({ root: e.target.value }, true)}
                  className="nodrag nowheel w-16 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200"
                >
                  {SCALE_ROOTS.map((r) => (
                    <option key={r} value={r} className="bg-[var(--surface-2)]">
                      {r}
                    </option>
                  ))}
                </select>
                <select
                  value={p.scaleMode ?? 'minor'}
                  onChange={(e) => setParam({ scaleMode: e.target.value }, true)}
                  className="nodrag nowheel flex-1 studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200"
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
                label="Transpose"
                value={p.transpose ?? 0}
                min={-24}
                max={24}
                step={1}
                unit=" st"
                onChange={(v) => setConditionalNumeric('transpose', v, 0.5)}
              />
              <SliderRow
                label="Scale Steps"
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
                    ['reverse', 'REV'],
                    ['palindrome', 'PALI'],
                    ['juxRev', 'JUX'],
                  ] as const
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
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
                label="Degrade"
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
              <label className="text-[10px] text-amber-300/90">Chained Methods</label>
              <input
                type="text"
                value={p.chain ?? ''}
                onChange={(e) => setParam({ chain: e.target.value }, true)}
                aria-label="Chained Methods"
                placeholder="every(4, rev)"
                className="nodrag nowheel w-full studio-well border border-white/12 rounded px-2 py-1 font-mono text-[10px] text-amber-200 focus:outline-none focus:border-amber-400/70"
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
                modKey="cutoff"
                label="Cutoff"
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
                label="Resonance"
                value={p.resonance ?? 2}
                min={0}
                max={15}
                step={0.2}
                onChange={(v) => setParam({ resonance: v }, false)}
              />
              {(p.filterType ?? 'lpf') === 'lpf' && (
                <SliderRow
                knob
                modKey="envDepth"
                  label="Env Depth"
                  value={p.envDepth ?? 0}
                  min={-6}
                  max={8}
                  step={0.25}
                  onChange={(v) => setConditionalNumeric('envDepth', v, 0.05)}
                />
              )}
              {(p.filterType ?? 'lpf') === 'lpf' && (
                <div className="flex items-center justify-between gap-2" title={showTips ? 'Filter model: 12 dB is gentle, 24 dB cuts steeper, ladder is the rounder, squelchier acid sound' : undefined}>
                  <span className="text-[10px] text-zinc-400">Model</span>
                  <select
                    aria-label="Filter model"
                    value={p.ftype ?? (p.ladder ? 'ladder' : '12db')}
                    onChange={(e) => setParam({ ftype: e.target.value as NodeParamValues['ftype'], ladder: undefined }, true)}
                    className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                  >
                    <option value="12db" className="bg-[var(--surface-2)]">12 dB</option>
                    <option value="24db" className="bg-[var(--surface-2)]">24 dB</option>
                    <option value="ladder" className="bg-[var(--surface-2)]">Ladder (acid)</option>
                  </select>
                </div>
              )}
            </>
          )}

          {patchNode.type === 'timeWindow' && (
            <>
              <SliderRow
                label="Zoom start"
                hint="Play only part of each cycle, stretched to fill it (.zoom)"
                value={p.zoomStart ?? 0}
                min={0}
                max={0.95}
                step={0.05}
                onChange={(v) => setParam({ zoomStart: Math.min(v, (p.zoomEnd ?? 1) - 0.05) }, true)}
              />
              <SliderRow
                label="Zoom end"
                hint="Play only part of each cycle, stretched to fill it (.zoom)"
                value={p.zoomEnd ?? 1}
                min={0.05}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ zoomEnd: Math.max(v, (p.zoomStart ?? 0) + 0.05) }, true)}
              />
              <SliderRow
                label="Squeeze"
                hint="Play the pattern faster and leave the rest of the cycle silent (.fastGap). 1 is off"
                value={p.fastGap ?? 1}
                min={1}
                max={4}
                step={0.25}
                unit="x"
                onChange={(v) => setParam({ fastGap: v }, true)}
              />
              <SliderRow
                label="Loop length"
                hint="Cut a window out of the running pattern and loop it, like a tape loop (.ribbon). 0 is off"
                value={p.ribbonCycles ?? 0}
                min={0}
                max={4}
                step={0.25}
                unit=" cyc"
                onChange={(v) => setParam({ ribbonCycles: v }, true)}
              />
              {(p.ribbonCycles ?? 0) > 0 && (
                <SliderRow
                  label="Loop start"
                  hint="Which cycle the loop window starts at"
                  value={p.ribbonOffset ?? 0}
                  min={0}
                  max={16}
                  step={0.25}
                  unit=" cyc"
                  onChange={(v) => setParam({ ribbonOffset: v }, true)}
                />
              )}
              <SliderRow
                label="Steps"
                hint="Sample the pattern into this many even steps per cycle, e.g. to turn an LFO into a stepped sequence (.segment). 0 is off"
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
                label="Attack"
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
                label="Decay"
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
                label="Sustain"
                value={p.sustain ?? 0.5}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ sustain: v }, false)}
              />
              <SliderRow
                knob
                modKey="release"
                label="Release"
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
              <SliderRow
                modKey="amount"
                label="Mix"
                value={p.amount ?? 0.35}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ amount: v }, false)}
              />
              <SliderRow
                modKey="time"
                label="Time"
                value={p.time ?? 0.25}
                min={0.04}
                max={1}
                step={0.02}
                unit="s"
                onChange={(v) => setParam({ time: v }, false)}
              />
              <SliderRow
                modKey="feedback"
                label="Feedback"
                value={p.feedback ?? 0.45}
                min={0.01}
                max={0.88}
                step={0.02}
                onChange={(v) => setParam({ feedback: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'reverb' && (
            <>
              <SliderRow
                modKey="amount"
                label="Room Mix"
                value={p.amount ?? 0.3}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ amount: v }, false)}
              />
              <SliderRow
                modKey="size"
                label="Size"
                value={p.size ?? 2.5}
                min={0.2}
                max={8}
                step={0.2}
                onChange={(v) => setParam({ size: v }, false)}
              />
            </>
          )}

          {patchNode.type === 'drive' && (
            <>
              <SoftClipperDisplay distort={p.distort ?? 0.2} />
              <SliderRow
                knob
                modKey="distort"
                label="Distort"
                value={p.distort ?? 0.2}
                min={0}
                max={4}
                step={0.05}
                onChange={(v) => setConditionalNumeric('distort', v, 0.01)}
              />
              <SliderRow
                knob
                modKey="crush"
                label="Bitcrush"
                value={p.crush ?? 0}
                min={0}
                max={16}
                step={1}
                onChange={(v) => setConditionalNumeric('crush', v, 0.99)}
              />
              <SliderRow
                knob
                modKey="phaser"
                label="Phaser"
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
                <label className="text-[10px] text-zinc-400">Chord Progression</label>
                <input
                  type="text"
                  value={p.progression ?? ''}
                  onChange={(e) => setParam({ progression: e.target.value }, true)}
                  aria-label="Chord Progression"
                  placeholder="<Cm9 Fm9 G7b9 Cm9>"
                  className="nodrag nowheel w-full studio-well border border-transparent rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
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
                    onClick={() => setParam({ chordOutput: val }, true)}
                    className={`nodrag py-0.5 rounded text-[10px] font-semibold cursor-pointer ${
                      (p.chordOutput ?? 'voicing') === val
                        ? 'bg-sky-500/20 text-sky-200'
                        : 'text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              {(p.chordOutput ?? 'voicing') === 'voicing' ? (
                <div className="grid grid-cols-2 gap-1">
                  <input
                    type="text"
                    aria-label="Voicing anchor note"
                    title="Anchor note the voicing is aligned to"
                    value={p.anchor ?? ''}
                    onChange={(e) => setParam({ anchor: e.target.value }, true)}
                    placeholder="c4"
                    className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                  />
                  <select
                    aria-label="Voicing mode"
                    value={p.voicingMode ?? 'above'}
                    onChange={(e) => setParam({ voicingMode: e.target.value as NodeParamValues['voicingMode'] }, true)}
                    className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                  >
                    <option value="above" className="bg-[var(--surface-2)]">above</option>
                    <option value="below" className="bg-[var(--surface-2)]">below</option>
                    <option value="duck" className="bg-[var(--surface-2)]">duck</option>
                    <option value="root" className="bg-[var(--surface-2)]">root</option>
                  </select>
                </div>
              ) : (
                <SliderRow
                  label="Root Octave"
                  value={p.rootOctave ?? 2}
                  min={0}
                  max={5}
                  step={1}
                  onChange={(v) => setParam({ rootOctave: v }, true)}
                />
              )}
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400 shrink-0">Voice</span>
                <select
                  aria-label="Voice"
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
              <SliderRow
                label="Off (echo shift)"
                value={p.offShift ?? 0}
                min={0}
                max={0.5}
                step={0.0625}
                onChange={(v) => setParam({ offShift: v }, true)}
              />
              {(p.offShift ?? 0) > 0 && (
                <SliderRow
                  label="Off Interval"
                  value={p.offInterval ?? 12}
                  min={-12}
                  max={24}
                  step={1}
                  unit=" st"
                  onChange={(v) => setParam({ offInterval: v }, true)}
                />
              )}
              <SliderRow
                label="Ply"
                value={p.ply ?? 1}
                min={1}
                max={4}
                step={1}
                unit="x"
                onChange={(v) => setParam({ ply: v }, true)}
              />
              <SliderRow
                label="Iter"
                value={p.iter ?? 1}
                min={1}
                max={8}
                step={1}
                onChange={(v) => setParam({ iter: v }, true)}
              />
              <SliderRow
                modKey="swing"
                label="Swing"
                value={p.swing ?? 0}
                min={0}
                max={0.33}
                step={0.01}
                onChange={(v) => setConditionalNumeric('swing', v)}
              />
              <div className="grid grid-cols-2 gap-1">
                <select
                  aria-label="Condition"
                  value={p.condition ?? 'none'}
                  onChange={(e) => setParam({ condition: e.target.value as NodeParamValues['condition'] }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <option value="none" className="bg-[var(--surface-2)]">no condition</option>
                  <option value="every" className="bg-[var(--surface-2)]">every N</option>
                  <option value="sometimes" className="bg-[var(--surface-2)]">sometimes</option>
                  <option value="often" className="bg-[var(--surface-2)]">often</option>
                  <option value="rarely" className="bg-[var(--surface-2)]">rarely</option>
                </select>
                <select
                  aria-label="Action"
                  value={p.action ?? 'rev'}
                  onChange={(e) => setParam({ action: e.target.value as NodeParamValues['action'] }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  <option value="rev" className="bg-[var(--surface-2)]">rev</option>
                  <option value="fast2" className="bg-[var(--surface-2)]">fast(2)</option>
                  <option value="octave" className="bg-[var(--surface-2)]">+octave</option>
                  <option value="ply2" className="bg-[var(--surface-2)]">ply(2)</option>
                  <option value="jux" className="bg-[var(--surface-2)]">jux(rev)</option>
                </select>
              </div>
              {p.condition === 'every' && (
                <SliderRow
                  label="Every N Cycles"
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
                <label className="text-[10px] text-zinc-400">Struct (rhythm)</label>
                <input
                  type="text"
                  value={p.structPattern ?? ''}
                  onChange={(e) => setParam({ structPattern: e.target.value }, true)}
                  aria-label="Struct (rhythm)"
                  placeholder="x ~ x x ~ x ~ ~"
                  className="nodrag nowheel w-full studio-well border border-white/10 rounded px-2 py-1 font-mono text-[11px] text-sky-200 focus:outline-none focus:border-amber-400/70"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-[10px] text-zinc-400">Mask (1 = play, 0 = mute)</label>
                <input
                  type="text"
                  value={p.maskPattern ?? ''}
                  onChange={(e) => setParam({ maskPattern: e.target.value }, true)}
                  aria-label="Mask (1 = play, 0 = mute)"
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
                label="Begin"
                value={p.begin ?? 0}
                min={0}
                max={0.95}
                step={0.01}
                onChange={(v) => setConditionalNumeric('begin', v)}
              />
              <SliderRow
                modKey="end"
                label="End"
                value={p.end ?? 1}
                min={0.05}
                max={1}
                step={0.01}
                onChange={(v) => setParam({ end: v }, (v < 0.999) !== ((p.end ?? 1) < 0.999))}
              />
              <SliderRow
                modKey="speed"
                label="Speed"
                value={p.speed ?? 1}
                min={-2}
                max={4}
                step={0.05}
                unit="x"
                onChange={(v) => setParam({ speed: v }, false)}
              />
              <SliderRow
                label="Choke Group (cut)"
                value={p.cutGroup ?? 0}
                min={0}
                max={8}
                step={1}
                onChange={(v) => setParam({ cutGroup: v }, true)}
              />
              <SliderRow
                label="Chop"
                value={p.chop ?? 1}
                min={1}
                max={32}
                step={1}
                onChange={(v) => setParam({ chop: v }, true)}
              />
              <SliderRow
                label="Slices"
                value={p.sliceCount ?? 0}
                min={0}
                max={32}
                step={1}
                onChange={(v) => setParam({ sliceCount: v }, true)}
              />
              {(p.sliceCount ?? 0) > 1 && (
                <input
                  type="text"
                  aria-label="Slice order pattern"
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
                Loop sample
              </button>
            </>
          )}

          {patchNode.type === 'color' && (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-zinc-400">Vowel</span>
                <select
                  value={p.vowel ?? ''}
                  onChange={(e) => setParam({ vowel: e.target.value }, true)}
                  className="nodrag nowheel studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70"
                >
                  {VOWELS.map((v) => (
                    <option key={v} value={v} className="bg-[var(--surface-2)]">
                      {v || 'off'}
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
                label="Shape"
                value={p.shape ?? 0}
                min={0}
                max={0.95}
                step={0.01}
                onChange={(v) => setConditionalNumeric('shape', v, 0.01)}
              />
              <SliderRow
                knob
                modKey="coarse"
                label="Coarse"
                value={p.coarse ?? 0}
                min={0}
                max={32}
                step={1}
                onChange={(v) => setConditionalNumeric('coarse', v, 0.99)}
              />
              <SliderRow
                knob
                modKey="tremolo"
                label="Tremolo Rate"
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
                  label="Tremolo Depth"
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
                Compressor
              </button>
            </>
          )}

          {patchNode.type === 'ott' && (
            <>
              <SliderRow
                label="Depth"
                hint="How hard it squashes: quiet parts come up, loud parts go down. 0 is off"
                value={p.ottDepth ?? 0.5}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ ottDepth: v }, true)}
              />
              <SliderRow
                label="Time"
                hint="Attack and release: low is tight and punchy, high is smooth and pumping"
                value={p.ottTime ?? 0.5}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => setParam({ ottTime: v }, true)}
              />
            </>
          )}

          {patchNode.type === 'duck' && (
            <>
              <SliderRow
                label="Duck Orbit"
                value={p.duckTarget ?? 2}
                min={1}
                max={12}
                step={1}
                onChange={(v) => setParam({ duckTarget: v }, true)}
              />
              <SliderRow
                modKey="duckDepth"
                label="Depth"
                value={p.duckDepth ?? 0.8}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) => setParam({ duckDepth: v }, false)}
              />
              <SliderRow
                modKey="duckAttack"
                label="Release"
                value={p.duckAttack ?? 0.15}
                min={0.01}
                max={1}
                step={0.01}
                unit="s"
                onChange={(v) => setParam({ duckAttack: v }, false)}
              />
              <span className="text-[10px] text-zinc-400 leading-snug">
                Every hit on this track pulls down the level of everything on that orbit.
              </span>
            </>
          )}

          {patchNode.type === 'trackOut' && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-zinc-100 truncate">{trackName}</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded studio-well border border-transparent text-zinc-300 tabular-nums">
                  Orbit {trackOrbit}
                </span>
              </div>
              <div className="h-2 w-full studio-well rounded-full overflow-hidden border border-transparent">
                <div
                  className="h-full rounded-full transition-all duration-75"
                  style={{
                    width: `${Math.round(gainToFader(trackLevel) * 100)}%`,
                    backgroundColor: trackLevel >= 1 ? '#f87171' : trackColor,
                  }}
                />
              </div>
              <span className="text-[10px] text-zinc-400">
                Mix gain, pan &amp; mute controlled live in Mixer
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
