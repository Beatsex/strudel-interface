import React from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Power, X } from 'lucide-react';
import { useTrackTelemetry } from '../../engine/useTrackTelemetry';
import { useProjectStore } from '../../store/useProjectStore';
import {
  NODE_TEMPLATES,
  type NodeCategory,
  type NodeParamValues,
  type PatchNode,
} from '../../types/project';

export interface AudioNodeData extends Record<string, unknown> {
  trackId: string;
  trackName: string;
  trackColor: string;
  trackOrbit: number;
  patchNode: PatchNode;
}

const CATEGORY_ACCENTS: Record<NodeCategory, string> = {
  source: '#22d3ee',
  combine: '#818cf8',
  transform: '#a78bfa',
  fx: '#34d399',
  output: '#fbbf24',
};

const SYNTH_OPTIONS = [
  'sawtooth',
  'supersaw',
  'triangle',
  'square',
  'sine',
  'pulse',
  'sbd',
  'white',
  'pink',
  'zzfx',
  'none',
];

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
  onChange: (next: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}) => (
  <div className="flex flex-col gap-0.5">
    <div className="flex items-center justify-between text-[10px]">
      <span className="text-slate-400">{label}</span>
      <span className="font-mono text-slate-200 tabular-nums">
        {step < 1 ? value.toFixed(step < 0.05 ? 2 : 1) : Math.round(value)}
        {unit}
      </span>
    </div>
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value))}
      className="nodrag nowheel studio-slider w-full"
    />
  </div>
);

export const AudioModuleNode: React.FC<NodeProps> = ({ data, selected }) => {
  const {
    trackId,
    trackName,
    trackColor,
    trackOrbit,
    patchNode,
  } = data as AudioNodeData;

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

  return (
    <div
      style={{
        borderColor: selected ? accent : '#263042',
        boxShadow:
          patchNode.type === 'trackOut' && trackActivity > 0.1
            ? `0 0 ${Math.round(18 * trackActivity)}px ${trackColor}44`
            : selected
              ? `0 0 0 1px ${accent}55, 0 8px 24px rgba(0,0,0,0.45)`
              : '0 6px 18px rgba(0,0,0,0.4)',
      }}
      className={`w-[228px] rounded-lg bg-[#141923] border text-slate-200 transition-opacity ${
        patchNode.bypassed ? 'opacity-50' : ''
      }`}
    >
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
      <div
        style={{ borderBottomColor: '#222b3a' }}
        className="px-2.5 py-1.5 border-b flex items-center justify-between gap-1.5 rounded-t-lg bg-[#181f2c]"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="w-2 h-2 rounded-full shrink-0"
            style={{
              backgroundColor: patchNode.bypassed ? '#475569' : accent,
              boxShadow:
                !patchNode.bypassed && trackActivity > 0.15
                  ? `0 0 8px ${accent}`
                  : undefined,
            }}
          />
          <span className="text-[11px] font-semibold tracking-wide text-slate-100 truncate">
            {patchNode.label}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <span className="text-[9px] font-mono uppercase text-slate-400">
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
                    ? 'text-slate-500 hover:text-slate-300'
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
                title="Remove node"
                className="nodrag p-0.5 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Module Body */}
      <div className="p-2.5 flex flex-col gap-2 text-xs">
        {patchNode.type === 'notePattern' && (
          <>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-slate-400">Mini-Notation Notes</label>
              <input
                type="text"
                value={p.pattern ?? ''}
                onChange={(e) => setParam({ pattern: e.target.value }, true)}
                placeholder="c3 eb3 g3 bb3"
                className="nodrag nowheel w-full bg-[#0b0f17] border border-[#283347] rounded px-2 py-1 font-mono text-[11px] text-cyan-200 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">Voice</span>
              <select
                value={p.synth ?? 'sawtooth'}
                onChange={(e) => setParam({ synth: e.target.value }, true)}
                className="nodrag nowheel bg-[#0b0f17] border border-[#283347] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-400"
              >
                {SYNTH_OPTIONS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {patchNode.type === 'drumPattern' && (
          <>
            <div className="flex flex-col gap-1">
              <label className="text-[10px] text-slate-400">Drum / Sample Pattern</label>
              <input
                type="text"
                value={p.pattern ?? ''}
                onChange={(e) => setParam({ pattern: e.target.value }, true)}
                placeholder="bd ~ sd [hh*2]"
                className="nodrag nowheel w-full bg-[#0b0f17] border border-[#283347] rounded px-2 py-1 font-mono text-[11px] text-cyan-200 focus:outline-none focus:border-cyan-400"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">Bank</span>
              <select
                value={p.bank ?? ''}
                onChange={(e) => setParam({ bank: e.target.value }, true)}
                className="nodrag nowheel bg-[#0b0f17] border border-[#283347] rounded px-1.5 py-0.5 text-[11px] text-slate-200 focus:outline-none focus:border-cyan-400"
              >
                {BANK_OPTIONS.map((b) => (
                  <option key={b.value} value={b.value}>
                    {b.label}
                  </option>
                ))}
              </select>
            </div>
          </>
        )}

        {patchNode.type === 'synthVoice' && (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] text-slate-400">Waveform</span>
              <select
                value={p.waveform ?? 'supersaw'}
                onChange={(e) => setParam({ waveform: e.target.value }, true)}
                className="nodrag nowheel bg-[#0b0f17] border border-[#283347] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200"
              >
                {SYNTH_OPTIONS.filter((w) => w !== 'none').map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </div>
            <SliderRow
              label="Detune"
              value={p.detune ?? 0}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => setConditionalNumeric('detune', v)}
            />
            <SliderRow
              label="FM Index"
              value={p.fm ?? 0}
              min={0}
              max={12}
              step={0.1}
              onChange={(v) => setConditionalNumeric('fm', v)}
            />
            <SliderRow
              label="FM Ratio"
              value={p.fmh ?? 2}
              min={0.5}
              max={8}
              step={0.1}
              onChange={(v) => setParam({ fmh: v }, false)}
            />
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
              className="nodrag nowheel w-full bg-[#0a0d14] border border-amber-500/35 rounded p-1.5 font-mono text-[10px] leading-relaxed text-amber-200 focus:outline-none focus:border-amber-400 resize-y"
            />
          </div>
        )}

        {patchNode.type === 'stack' && (
          <div className="text-[10px] text-slate-400 leading-snug">
            Connect multiple sources or chains into this input to layer them in parallel with{' '}
            <code className="text-indigo-300">stack()</code>.
          </div>
        )}

        {patchNode.type === 'speed' && (
          <>
            <div className="grid grid-cols-2 gap-1 bg-[#0b0f17] p-0.5 rounded border border-[#242e40]">
              {(['fast', 'slow'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setParam({ speedMode: m }, true)}
                  className={`nodrag py-0.5 rounded text-[10px] font-semibold uppercase cursor-pointer ${
                    (p.speedMode ?? 'fast') === m
                      ? 'bg-violet-500/25 text-violet-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  .{m}()
                </button>
              ))}
            </div>
            <SliderRow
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
                className="nodrag nowheel w-16 bg-[#0b0f17] border border-[#283347] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200"
              >
                {SCALE_ROOTS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <select
                value={p.scaleMode ?? 'minor'}
                onChange={(e) => setParam({ scaleMode: e.target.value }, true)}
                className="nodrag nowheel flex-1 bg-[#0b0f17] border border-[#283347] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200"
              >
                {SCALE_MODES.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <SliderRow
              label="Transpose"
              value={p.transpose ?? 0}
              min={-24}
              max={24}
              step={1}
              unit=" st"
              onChange={(v) => setConditionalNumeric('transpose', v, 0.5)}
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
                      ? 'bg-violet-500/25 text-violet-200 border-violet-400/50'
                      : 'bg-[#0c1018] text-slate-400 border-[#252f42] hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <SliderRow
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
            <label className="text-[10px] text-violet-300">Chained Methods</label>
            <input
              type="text"
              value={p.chain ?? ''}
              onChange={(e) => setParam({ chain: e.target.value }, true)}
              placeholder="every(4, rev)"
              className="nodrag nowheel w-full bg-[#0b0f17] border border-violet-500/35 rounded px-2 py-1 font-mono text-[10px] text-violet-200 focus:outline-none focus:border-violet-400"
            />
          </div>
        )}

        {patchNode.type === 'filter' && (
          <>
            <div className="grid grid-cols-3 gap-1 bg-[#0b0f17] p-0.5 rounded border border-[#242e40]">
              {(['lpf', 'hpf', 'bpf'] as const).map((ft) => (
                <button
                  key={ft}
                  type="button"
                  onClick={() => setParam({ filterType: ft }, true)}
                  className={`nodrag py-0.5 rounded text-[10px] font-mono uppercase cursor-pointer ${
                    (p.filterType ?? 'lpf') === ft
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {ft}
                </button>
              ))}
            </div>
            <SliderRow
              label="Cutoff"
              value={p.cutoff ?? 1400}
              min={60}
              max={8000}
              step={20}
              unit=" Hz"
              onChange={(v) => setParam({ cutoff: v }, false)}
            />
            <SliderRow
              label="Resonance"
              value={p.resonance ?? 2}
              min={0}
              max={15}
              step={0.2}
              onChange={(v) => setParam({ resonance: v }, false)}
            />
            {(p.filterType ?? 'lpf') === 'lpf' && (
              <SliderRow
                label="Env Depth"
                value={p.envDepth ?? 0}
                min={-6}
                max={8}
                step={0.25}
                onChange={(v) => setConditionalNumeric('envDepth', v, 0.05)}
              />
            )}
          </>
        )}

        {patchNode.type === 'envelope' && (
          <>
            <SliderRow
              label="Attack"
              value={p.attack ?? 0.01}
              min={0.002}
              max={1.5}
              step={0.01}
              unit="s"
              onChange={(v) => setParam({ attack: v }, false)}
            />
            <SliderRow
              label="Decay"
              value={p.decay ?? 0.2}
              min={0.01}
              max={1.5}
              step={0.01}
              unit="s"
              onChange={(v) => setParam({ decay: v }, false)}
            />
            <SliderRow
              label="Sustain"
              value={p.sustain ?? 0.5}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => setParam({ sustain: v }, false)}
            />
            <SliderRow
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
              label="Mix"
              value={p.amount ?? 0.35}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => setParam({ amount: v }, false)}
            />
            <SliderRow
              label="Time"
              value={p.time ?? 0.25}
              min={0.04}
              max={1}
              step={0.02}
              unit="s"
              onChange={(v) => setParam({ time: v }, false)}
            />
            <SliderRow
              label="Feedback"
              value={p.feedback ?? 0.45}
              min={0}
              max={0.88}
              step={0.02}
              onChange={(v) => setParam({ feedback: v }, false)}
            />
          </>
        )}

        {patchNode.type === 'reverb' && (
          <>
            <SliderRow
              label="Room Mix"
              value={p.amount ?? 0.3}
              min={0}
              max={1}
              step={0.02}
              onChange={(v) => setParam({ amount: v }, false)}
            />
            <SliderRow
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
            <SliderRow
              label="Distort"
              value={p.distort ?? 0.2}
              min={0}
              max={4}
              step={0.05}
              onChange={(v) => setConditionalNumeric('distort', v, 0.01)}
            />
            <SliderRow
              label="Bitcrush"
              value={p.crush ?? 0}
              min={0}
              max={16}
              step={1}
              onChange={(v) => setConditionalNumeric('crush', v, 0.99)}
            />
            <SliderRow
              label="Phaser"
              value={p.phaser ?? 0}
              min={0}
              max={8}
              step={0.2}
              onChange={(v) => setConditionalNumeric('phaser', v, 0.05)}
            />
          </>
        )}

        {patchNode.type === 'trackOut' && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold text-slate-100 truncate">{trackName}</span>
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-[#0c1018] border border-[#283347] text-slate-300">
                Orbit {trackOrbit}
              </span>
            </div>
            <div className="h-2 w-full bg-[#090d14] rounded-full overflow-hidden border border-[#202938]">
              <div
                className="h-full rounded-full transition-all duration-75"
                style={{
                  width: `${Math.round(trackLevel * 100)}%`,
                  backgroundColor: trackLevel > 0.85 ? '#fb7185' : trackColor,
                }}
              />
            </div>
            <span className="text-[10px] text-slate-400">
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
  );
};
