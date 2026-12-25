import React, { useRef } from 'react';
import { filterGainDb, logUnit, toPath, unitLog, type FilterKind, type FilterModel, type Pt } from './curves';
import { useHintStore } from '../../../store/useHintStore';
import { tr } from '../../../i18n';

interface Props {
  kind: FilterKind;
  cutoff: number;
  resonance: number;
  model: FilterModel;
  /** Filter envelope depth; shown as a marker when the low-pass is swept. */
  envDepth?: number;
  /** Drag moves cutoff (x, log) and resonance (y). */
  onChange: (cutoff: number, resonance: number) => void;
}

const W = 200;
const H = 56;
const F_LO = 30;
const F_HI = 16000;
const DB_TOP = 18;
const DB_BOTTOM = -48;
const Q_MAX = 15;

const yOfDb = (db: number) => ((DB_TOP - Math.max(DB_BOTTOM, Math.min(DB_TOP, db))) / (DB_TOP - DB_BOTTOM)) * H;

/** Frequency response of the filter; drag the curve to set cutoff (left-right) and resonance (up-down). */
export const FilterCurveDisplay: React.FC<Props> = ({ kind, cutoff, resonance, model, envDepth = 0, onChange }) => {
  const ref = useRef<SVGSVGElement>(null);
  const dragging = useRef(false);

  const pts: Pt[] = [];
  for (let i = 0; i <= 80; i++) {
    const f = unitLog(i / 80, F_LO, F_HI);
    pts.push([(i / 80) * W, yOfDb(filterGainDb(kind, f, cutoff, resonance, model))]);
  }
  const cx = Math.min(W, Math.max(0, logUnit(Math.max(F_LO, cutoff), F_LO, F_HI) * W));
  const cy = yOfDb(filterGainDb(kind, cutoff, cutoff, resonance, model));

  const apply = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    const u = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
    const v = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    const hz = Math.round(unitLog(u, F_LO, F_HI) / 10) * 10;
    const q = Math.round(v * Q_MAX * 5) / 5;
    useHintStore.getState().setHint({ label: tr('Filter curve'), value: `${hz} Hz, Q ${q.toFixed(1)}`, tone: 'active' });
    onChange(Math.max(60, Math.min(8000, hz)), q);
  };

  return (
    <div className="nodrag nowheel studio-well rounded p-1 relative">
      <svg
        ref={ref}
        role="img"
        aria-label={tr('{0} filter at {1} Hz, resonance {2}. Drag to change.', kind, Math.round(cutoff), resonance.toFixed(1))}
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-[56px] cursor-crosshair touch-none"
        preserveAspectRatio="none"
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          apply(e);
        }}
        onPointerMove={(e) => dragging.current && apply(e)}
        onPointerUp={() => (dragging.current = false)}
        onPointerCancel={() => (dragging.current = false)}
      >
        <line x1={0} x2={W} y1={yOfDb(0)} y2={yOfDb(0)} stroke="var(--border-subtle)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        {[100, 1000, 10000].map((f) => (
          <line key={f} x1={logUnit(f, F_LO, F_HI) * W} x2={logUnit(f, F_LO, F_HI) * W} y1={0} y2={H} stroke="var(--border-subtle)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        <path d={`${toPath(pts)} L${W} ${H} L0 ${H} Z`} fill="var(--accent-amber)" fillOpacity={0.14} />
        <path d={toPath(pts)} fill="none" stroke="var(--accent-amber)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        {kind === 'lpf' && Math.abs(envDepth) > 0.05 && (
          // the envelope sweeps the cutoff up (or down) from here
          <line
            x1={cx}
            x2={Math.min(W, Math.max(0, cx + Math.sign(envDepth) * Math.min(60, Math.abs(envDepth) * 8)))}
            y1={cy - 6}
            y2={cy - 6}
            stroke="var(--text-primary)"
            strokeWidth={2}
            strokeDasharray="3 2"
            vectorEffect="non-scaling-stroke"
          />
        )}
        <circle cx={cx} cy={cy} r={3.5} fill="var(--text-primary)" stroke="var(--accent-amber)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="absolute top-1 right-1.5 flex gap-1 pointer-events-none text-[11px] font-mono">
        <span className="px-1 rounded bg-black/30 text-[var(--text-secondary)]">{model === '12db' ? '12 dB' : model === '24db' ? '24 dB' : tr('ladder')}</span>
        {kind === 'lpf' && Math.abs(envDepth) > 0.05 && (
          <span className="px-1 rounded bg-black/30 text-[var(--accent-amber)]">{tr('lpenv')} {envDepth > 0 ? '+' : '−'}{Math.abs(envDepth)}</span>
        )}
      </div>
    </div>
  );
};
