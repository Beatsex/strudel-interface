import React from 'react';
import { X } from 'lucide-react';
import { modRange, modTargets, readsPerNote, targetOf } from '../../compiler/modulators';
import { tr } from '../../i18n';
import { isModulator } from '../../store/patchGraph';
import { useProjectStore } from '../../store/useProjectStore';
import { LFO_NODE_SHAPES, LFO_SYNCS, type LfoNodeShape, type LfoSync, type NodeParamValues, type PatchNode } from '../../types/project';
import { ChoiceRow } from './controls';
import { ParamRows, paramLabel } from './ParamRows';
import { toPath } from './visuals/curves';
import { LfoScope } from './visuals/LfoScope';
import { lfoValue } from './visuals/lfoCurve';
import { OscillatorAdsrDisplay } from './visuals/OscillatorAdsrDisplay';

const SHAPE_NAMES: Record<LfoNodeShape, string> = { sine: 'Sine', tri: 'Triangle', ramp: 'Ramp up', saw: 'Ramp down', square: 'Square', random: 'Random steps', drift: 'Random drift' };
const SYNCS = ['free', ...Object.keys(LFO_SYNCS)] as LfoSync[];
const selectClass =
  'nodrag nowheel min-w-0 flex-1 studio-well border border-white/10 rounded px-1 py-0.5 text-[11px] text-zinc-200 focus:outline-none focus:border-amber-400/70';

const short = (v: number) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 100) / 100));

/** What the module moves: one row per cable, and a menu to run another. */
const Targets: React.FC<{ trackId: string; node: PatchNode }> = ({ trackId, node }) => {
  const track = useProjectStore((s) => s.project.tracks.find((t) => t.id === trackId));
  const connectNodes = useProjectStore((s) => s.connectNodes);
  const setEdgeParam = useProjectStore((s) => s.setEdgeParam);
  const deleteEdge = useProjectStore((s) => s.deleteEdge);
  if (!track) return null;
  const cables = track.edges.filter((e) => e.source === node.id);
  const free = track.nodes.filter((n) => !isModulator(n) && !cables.some((e) => e.target === n.id) && modTargets(n, node.type).length > 0);
  const p = node.params;
  return (
    <div className="flex flex-col gap-1 border-t border-white/10 pt-1.5">
      <span className="text-[11px] text-zinc-400">{tr('Moves')}</span>
      {cables.map((e) => {
        const target = track.nodes.find((n) => n.id === e.target);
        const param = target && targetOf(target, node.type, e.param);
        if (!target || !param) return null;
        const depth = p.lfoDepth ?? 0.5;
        const amount = p.envAmount ?? 0.5;
        const { low, high } = node.type === 'lfo' ? modRange(target, param, depth, depth) : modRange(target, param, Math.max(0, -amount), Math.max(0, amount));
        return (
          <div key={e.id} className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1">
              <span className="w-16 truncate text-[11px] text-zinc-200" title={tr(target.label)}>{tr(target.label)}</span>
              <select aria-label={tr('What it moves on {0}', tr(target.label))} value={param} onChange={(ev) => setEdgeParam(trackId, e.id, ev.target.value)} className={selectClass}>
                {modTargets(target, node.type).map((t) => (
                  <option key={t} value={t} className="bg-[var(--surface-2)]">{paramLabel(t)}</option>
                ))}
              </select>
              <button type="button" aria-label={tr('Unplug from {0}', tr(target.label))} onClick={() => deleteEdge(trackId, e.id)} className="nodrag p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer">
                <X className="w-3 h-3" />
              </button>
            </div>
            <span className="text-[11px] font-mono text-zinc-500 tabular-nums">
              {short(low)} – {short(high)}
              {node.type === 'lfo' && readsPerNote(p, target, param) && (
                <span title={tr('Read once at the start of each note, because this shape or knob cannot move while a note sounds')}> · {tr('per note')}</span>
              )}
            </span>
          </div>
        );
      })}
      {free.length > 0 && (
        <select aria-label={tr('Move another module')} value="" onChange={(e) => e.target.value && connectNodes(trackId, node.id, e.target.value)} className={selectClass}>
          <option value="" className="bg-[var(--surface-2)]">{cables.length ? tr('Another module…') : tr('Choose a module, or drag the cable…')}</option>
          {free.map((n) => (
            <option key={n.id} value={n.id} className="bg-[var(--surface-2)]">{tr(n.label)}</option>
          ))}
        </select>
      )}
    </div>
  );
};

/** Controls of the LFO and the Mod Envelope. */
export const ModulatorBody: React.FC<{ trackId: string; node: PatchNode; set: (patch: Partial<NodeParamValues>) => void }> = ({ trackId, node, set }) => {
  const p = node.params;
  if (node.type === 'modEnv')
    return (
      <>
        <OscillatorAdsrDisplay adsr={{ attack: p.envAttack ?? 0.05, decay: p.envDecay ?? 0.3, sustain: p.envSustain ?? 0, release: p.envRelease ?? 0.1 }} />
        <ParamRows names={['envAmount', 'envAttack', 'envDecay', 'envSustain', 'envRelease']} params={p} set={set} />
        <Targets trackId={trackId} node={node} />
      </>
    );
  const shape = p.lfoShape ?? 'sine';
  return (
    <>
      <LfoScope params={p} onChange={set} />
      <div role="group" aria-label={tr('LFO shape')} className="grid grid-cols-7 gap-0.5">
        {LFO_NODE_SHAPES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={shape === s}
            aria-label={tr(SHAPE_NAMES[s])}
            title={tr(SHAPE_NAMES[s])}
            onClick={() => set({ lfoShape: s })}
            className={`nodrag rounded border p-1 cursor-pointer ${shape === s ? 'bg-violet-500/25 border-violet-400/50 text-violet-200' : 'border-transparent text-zinc-500 hover:text-zinc-200 hover:bg-white/5'}`}
          >
            <svg viewBox="0 0 20 12" className="w-full h-3" aria-hidden>
              <path d={toPath(Array.from({ length: 41 }, (_, i) => [i / 2, 11 - lfoValue(s, (i / 40) * (s === 'random' || s === 'drift' ? 4 : 1)) * 10]))} fill="none" stroke="currentColor" strokeWidth={1.4} />
            </svg>
          </button>
        ))}
      </div>
      <ChoiceRow label={tr('Length')} value={p.lfoSync ?? '1 bar'} options={SYNCS} names={{ free: tr('free'), '8 bars': tr('8 bars'), '4 bars': tr('4 bars'), '2 bars': tr('2 bars'), '1 bar': tr('1 bar') }} onChange={(lfoSync) => set({ lfoSync })} />
      <ParamRows
        names={[...(p.lfoSync === 'free' ? (['lfoRate'] as const) : []), 'lfoDepth', 'lfoPhase', ...(shape === 'tri' || shape === 'square' ? (['lfoSkew'] as const) : [])]}
        params={p}
        set={set}
      />
      {shape !== 'random' && shape !== 'drift' && (
        <ChoiceRow label={tr('Follows')} value={p.lfoMode ?? 'smooth'} options={['smooth', 'note']} names={{ smooth: tr('smoothly'), note: tr('once per note') }} onChange={(lfoMode) => set({ lfoMode })} />
      )}
      <label className="nodrag flex items-center justify-between text-[11px] text-zinc-400">
        {tr('Restart with every note')}
        <input type="checkbox" checked={Boolean(p.lfoRetrig)} onChange={(e) => set({ lfoRetrig: e.target.checked })} />
      </label>
      <Targets trackId={trackId} node={node} />
    </>
  );
};
