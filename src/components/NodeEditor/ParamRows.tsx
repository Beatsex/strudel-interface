import React from 'react';
import { SIMPLE_MODULES } from '../../compiler/simpleModules';
import { tr } from '../../i18n';
import { MODULE_PARAMS, PARAM_REST, type ModuleParam, type ParamName } from '../../types/moduleParams';
import { NODE_TEMPLATES, type NodeParamValues, type PatchNodeType } from '../../types/project';
import { ChoiceRow, ModContext, SliderRow } from './controls';

/** Modules whose controls are nothing but their parameters, in this order. */
export const PARAM_ROWS: Partial<Record<PatchNodeType, ParamName[]>> = Object.fromEntries(
  (['chorus', 'flanger', 'compressor', 'stereo', 'level', 'pitchMotion', 'fmStack', 'wavetable', 'zzfx', 'rhythm'] as const).map((type) => [type, Object.keys(MODULE_PARAMS[type]) as ParamName[]]),
);

const LABELS: Partial<Record<ParamName, string>> = {
  fltAttack: 'Env attack', fltDecay: 'Env decay', fltSustain: 'Env sustain', fltRelease: 'Env release', fltAnchor: 'Env anchor', fltDrive: 'Filter drive',
  wobbleFilter: 'Filter type', gatePhase: 'Phase', duckOnset: 'Onset', reverbDry: 'Dry level',
  loopBegin: 'Loop start', loopEnd: 'Loop end', striate: 'Striate', sampleFit: 'Stretch to fit', sliceMode: 'Slice mode',
  chorusMix: 'Mix', chorusRate: 'Rate', chorusDepth: 'Depth', chorusTime: 'Time',
  flangeMix: 'Mix', flangeRate: 'Rate', flangeDepth: 'Depth', flangeTime: 'Time', flangeFeedback: 'Feedback',
  compThreshold: 'Threshold', compRatio: 'Ratio', compKnee: 'Knee', compAttack: 'Attack', compRelease: 'Release', compGain: 'Output',
  panPos: 'Pan', juxAmount: 'Side copy', juxAction: 'Copy does',
  noteLength: 'Note length', levelVelocity: 'Velocity', levelPost: 'Level',
  pmAmount: 'Pitch amount', pmAttack: 'Attack', pmDecay: 'Decay', pmSustain: 'Sustain', pmRelease: 'Release', pmCurve: 'Curve', pmVibRate: 'Vibrato rate', pmVibDepth: 'Vibrato depth',
  op1Amount: 'Op 1 amount', op1Ratio: 'Op 1 ratio', op1Wave: 'Op 1 wave', op1Attack: 'Op 1 attack',
  op2Amount: 'Op 2 amount', op2Ratio: 'Op 2 ratio', op2Wave: 'Op 2 wave',
  op3Amount: 'Op 3 amount', op3Ratio: 'Op 3 ratio', op3Wave: 'Op 3 wave',
  wtPos: 'Position', wtEnv: 'Envelope', wtAttack: 'Env attack', wtDecay: 'Env decay', wtSustain: 'Env sustain', wtRate: 'Sweep rate', wtDepth: 'Sweep depth', wtShape: 'Sweep shape',
  warpMode: 'Warp mode', warpAmount: 'Warp', warpRate: 'Warp rate', warpDepth: 'Warp depth',
  zSlide: 'Slide', zJump: 'Jump', zJumpTime: 'Jump time', zNoise: 'Noise', zMod: 'Modulation', zCrush: 'Crush', zEcho: 'Echo', zCurve: 'Wave bend', zRandom: 'Random pitch',
  linger: 'Stutter', shuffleParts: 'Shuffle', scrambleParts: 'Scramble', chunkParts: 'Chunk', chunkAction: 'Chunk does', hurry: 'Hurry', press: 'Off-beat', late: 'Delay', brak: 'Break',
  envAmount: 'Amount', envAttack: 'Attack', envDecay: 'Decay', envSustain: 'Sustain', envRelease: 'Release',
  lfoRate: 'Rate', lfoPhase: 'Phase', lfoSkew: 'Skew', lfoDepth: 'Depth',
  // Knobs that belong to other modules, as an LFO's list of what it can move
  cutoff: 'Cutoff', resonance: 'Resonance', envDepth: 'Env Depth', amount: 'Amount', time: 'Time', feedback: 'Feedback', size: 'Size', distort: 'Distort', crush: 'Crush',
  fm: 'FM amount', fmh: 'FM ratio', fmdecay: 'FM decay', fmsustain: 'FM sustain', pw: 'Pulse width', pwsweep: 'PWM depth', pwrate: 'PWM rate', vibmod: 'Vibrato depth', vib: 'Vibrato rate',
  penv: 'Pitch drop', pdecay: 'Pitch glide', noise: 'Noise', detune: 'Detune', spread: 'Spread', wobbleCutoff: 'Cutoff', wobbleResonance: 'Resonance', wobbleRate: 'Rate', wobbleDepth: 'Depth',
  shaperDrive: 'Drive', shaperLevel: 'Level', phaserRate: 'Rate', phaserDepth: 'Depth', phaserCenter: 'Center', phaserSweep: 'Sweep', gateDepth: 'Depth', gateSkew: 'Width', duckDepth: 'Depth', duckAttack: 'Release', djf: 'Filter',
};
/** "Phaser rate" for a parameter that has no label of its own here. */
export const paramLabel = (name: string): string =>
  tr(LABELS[name as ParamName] ?? name.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase()));

const CHOICES: Record<string, string> = { rev: 'reverse', fast2: 'double speed', octave: '+octave', ply2: 'repeat hits', note: 'note', off: 'off', slice: 'slice', splice: 'splice', free: 'free' };

/** Whether the change adds or removes a call; if not, the running code picks the new value up by itself. */
function rebuilds(type: PatchNodeType, name: ParamName, from: unknown, to: unknown): boolean {
  const groups = SIMPLE_MODULES[type];
  if (!groups || typeof to !== 'number') return true;
  if (groups.some((g) => g.gate === name)) return !from || !to;
  const neutral = groups.flatMap((g) => g.calls).find((c) => c.param === name)?.neutral;
  return neutral !== undefined && (from === neutral || to === neutral);
}

const stepFor = (spec: Extract<ModuleParam, { kind: 'number' }>): number => {
  const span = spec.max - spec.min;
  return spec.int ? 1 : span <= 0.05 ? 0.001 : span <= 3 ? 0.01 : span <= 60 ? 0.1 : 1;
};

/** One control per parameter, with range, unit and hint from the parameter table. */
export const ParamRows: React.FC<{
  type?: PatchNodeType;
  names: ParamName[];
  params: NodeParamValues;
  set: (patch: Partial<NodeParamValues>, isStructural: boolean) => void;
}> = ({ names, params, set, ...props }) => {
  const type = React.useContext(ModContext)?.type ?? props.type!;
  const values = { ...PARAM_REST, ...NODE_TEMPLATES[type].defaultParams, ...params };
  return (
    <>
      {names.map((name) => {
        const spec = MODULE_PARAMS[type][name];
        const value = values[name];
        const label = paramLabel(name);
        const change = (next: unknown) => set({ [name]: next }, rebuilds(type, name, value, next));
        if (spec?.kind === 'number')
          return (
            <SliderRow
              key={name}
              knob
              label={label}
              value={Number(value ?? spec.min)}
              min={spec.min}
              max={spec.max}
              step={stepFor(spec)}
              unit={/\bseconds\b/.test(spec.hint ?? '') ? 's' : ''}
              param={name}
              modKey={spec.lfo ? name : undefined}
              onChange={change}
            />
          );
        if (spec?.kind === 'choice')
          return (
            <ChoiceRow
              key={name}
              label={label}
              hint={spec.hint && tr(spec.hint)}
              value={String(value ?? spec.options[0])}
              options={spec.options}
              names={Object.fromEntries(spec.options.filter((o) => CHOICES[o]).map((o) => [o, tr(CHOICES[o])]))}
              onChange={change}
            />
          );
        return (
          <label key={name} className="nodrag flex items-center justify-between text-[11px] text-zinc-400" title={spec?.hint && tr(spec.hint)}>
            {label}
            <input type="checkbox" checked={Boolean(value)} onChange={(e) => change(e.target.checked)} />
          </label>
        );
      })}
    </>
  );
};
