import React, { useEffect, useRef } from 'react';
import { sweepsPerCycle } from '../../../compiler/modulators';
import { strudelEngine } from '../../../engine/strudelEngine';
import { tr } from '../../../i18n';
import { useHintStore } from '../../../store/useHintStore';
import type { NodeParamValues } from '../../../types/project';
import { toPath, type Pt } from './curves';
import { lfoValue } from './lfoCurve';

const W = 200;
const H = 84;
/** Sweeps shown side by side. */
const SWEEPS = 2;

/** The LFO's wave with a point running along it; drag up and down for depth, sideways for phase. */
export const LfoScope: React.FC<{ params: NodeParamValues; onChange: (patch: Partial<NodeParamValues>) => void }> = ({ params: p, onChange }) => {
  const shape = p.lfoShape ?? 'sine';
  const depth = p.lfoDepth ?? 0.5;
  const phase = p.lfoPhase ?? 0;
  const skew = shape === 'tri' || shape === 'square' ? (p.lfoSkew ?? 0.5) : 0.5;
  const drag = useRef<{ x: number; y: number; depth: number; phase: number } | null>(null);
  const dot = useRef<SVGCircleElement>(null);

  const yAt = (sweeps: number) => H / 2 - (lfoValue(shape, sweeps + phase, skew) - 0.5) * depth * (H - 10);
  const points: Pt[] = Array.from({ length: 201 }, (_, i) => [(i / 200) * W, yAt((i / 200) * SWEEPS)]);

  // Moves the point without rendering React for every frame
  const place = useRef<(sweeps: number) => void>(() => {});
  place.current = (sweeps) => {
    const at = ((sweeps % SWEEPS) + SWEEPS) % SWEEPS;
    dot.current?.setAttribute('cx', String((at / SWEEPS) * W));
    dot.current?.setAttribute('cy', String(yAt(at)));
  };
  const sync = sweepsPerCycle(p);
  const rate = p.lfoRate ?? 1;
  useEffect(
    () =>
      strudelEngine.subscribeTelemetry(({ cycle, isPlaying }) => {
        dot.current?.setAttribute('visibility', isPlaying ? 'visible' : 'hidden');
        // A free LFO keeps its own time; superdough's exact start is not known here, so the point shows its speed
        if (isPlaying) place.current(sync === undefined ? (performance.now() / 1000) * rate : cycle * sync);
      }),
    [sync, rate],
  );

  const change = (nextDepth: number, nextPhase: number) => {
    const d = Math.round(Math.min(1, Math.max(0, nextDepth)) * 100) / 100;
    const ph = Math.round((nextPhase - Math.floor(nextPhase)) * 100) / 100;
    useHintStore.getState().setHint({ label: tr('LFO wave'), value: tr('depth {0}%, phase {1}%', Math.round(d * 100), Math.round(ph * 100)), tone: 'active' });
    onChange({ lfoDepth: d, lfoPhase: ph === 1 ? 0 : ph });
  };

  return (
    <div className="nodrag nowheel studio-well rounded p-1">
      <svg
        role="slider"
        tabIndex={0}
        aria-label={tr('LFO wave: up and down changes the depth, left and right the phase')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(depth * 100)}
        aria-valuetext={tr('depth {0}%, phase {1}%', Math.round(depth * 100), Math.round(phase * 100))}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[84px] cursor-move touch-none focus-visible:outline focus-visible:outline-amber-400"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, depth, phase };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const from = drag.current;
          if (!from) return;
          const box = e.currentTarget.getBoundingClientRect();
          change(from.depth - (e.clientY - from.y) / box.height, from.phase - ((e.clientX - from.x) / box.width) * SWEEPS);
        }}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onKeyDown={(e) => {
          const step = { ArrowUp: [0.05, 0], ArrowDown: [-0.05, 0], ArrowLeft: [0, 0.05], ArrowRight: [0, -0.05] }[e.key];
          if (!step) return;
          // The arrows would move the module on the canvas
          e.preventDefault();
          e.stopPropagation();
          change(depth + step[0], phase + step[1]);
        }}
      >
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} stroke="var(--border-subtle)" vectorEffect="non-scaling-stroke" />
        <line x1={W / 2} x2={W / 2} y1={0} y2={H} stroke="var(--border-subtle)" vectorEffect="non-scaling-stroke" />
        <path d={`${toPath(points)} L${W} ${H / 2} L0 ${H / 2} Z`} fill="#a78bfa" fillOpacity={0.16} />
        <path d={toPath(points)} fill="none" stroke="#a78bfa" strokeWidth={2} vectorEffect="non-scaling-stroke" />
        <circle ref={dot} r={4} fill="var(--accent-amber)" visibility="hidden" />
      </svg>
    </div>
  );
};
