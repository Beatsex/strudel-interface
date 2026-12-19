import React from 'react';
import { shapeK, toPath, transferPoints } from './curves';

interface Props {
  /** `.shape()` amount 0..0.95 */
  shape?: number;
  /** `.distort()` amount (k) */
  distort?: number;
  /** Compressor threshold in dB; draws the level the loud signal is held under. */
  compressorThreshold?: number;
}

const S = 56;

/** Input-to-output curve of the waveshapers: the more it bends, the harder peaks are squashed. */
export const SoftClipperDisplay: React.FC<Props> = ({ shape = 0, distort = 0, compressorThreshold }) => {
  const identity: [number, number][] = [[0, S - 1], [S, 1]];
  const ceiling = compressorThreshold === undefined ? null : 10 ** (compressorThreshold / 20);
  const ceilY = ceiling === null ? null : S / 2 - Math.min(1, ceiling) * (S / 2 - 1);
  return (
    <div className="studio-well rounded p-1 flex justify-center" aria-hidden>
      <svg viewBox={`0 0 ${S} ${S}`} className="h-[56px] w-[56px]">
        <line x1={S / 2} x2={S / 2} y1={0} y2={S} stroke="var(--border-subtle)" vectorEffect="non-scaling-stroke" />
        <line x1={0} x2={S} y1={S / 2} y2={S / 2} stroke="var(--border-subtle)" vectorEffect="non-scaling-stroke" />
        <path d={toPath(identity)} stroke="var(--text-muted)" strokeDasharray="2 2" fill="none" vectorEffect="non-scaling-stroke" />
        {ceilY !== null && (
          <>
            <line x1={0} x2={S} y1={ceilY} y2={ceilY} stroke="var(--text-secondary)" strokeDasharray="1 2" vectorEffect="non-scaling-stroke" />
            <line x1={0} x2={S} y1={S - ceilY} y2={S - ceilY} stroke="var(--text-secondary)" strokeDasharray="1 2" vectorEffect="non-scaling-stroke" />
          </>
        )}
        {shape > 0.005 && <path d={toPath(transferPoints(shapeK(shape), S, S))} fill="none" stroke="var(--accent-amber)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />}
        {distort > 0.005 && (
          <path d={toPath(transferPoints(distort, S, S))} fill="none" stroke="var(--text-primary)" strokeWidth={1.5} strokeOpacity={0.8} vectorEffect="non-scaling-stroke" />
        )}
      </svg>
    </div>
  );
};
