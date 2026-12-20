import React from 'react';
import { adsrPoints, toPath, waveformPoints } from './curves';

interface Props {
  /** Oscillator waveform to draw; leave out for an envelope-only view. */
  waveform?: string;
  pulseWidth?: number;
  /** Seconds, sustain 0..1; leave out for a waveform-only view. */
  adsr?: { attack: number; decay: number; sustain: number; release: number };
}

const W = 96;
const H = 34;

/** Waveform and/or ADSR outline that follow the module's values. */
export const OscillatorAdsrDisplay: React.FC<Props> = ({ waveform, pulseWidth, adsr }) => {
  const wave = waveform ? waveformPoints(waveform, W, H, pulseWidth ?? 0.5) : null;
  const env = adsr ? adsrPoints(adsr.attack, adsr.decay, adsr.sustain, adsr.release, W, H - 2) : null;
  return (
    <div className="flex gap-1.5 studio-well rounded p-1" aria-hidden>
      {wave && (
        <svg viewBox={`0 0 ${W} ${H}`} className="flex-1 min-w-0 h-[34px]" preserveAspectRatio="none">
          <path d={toPath(wave)} fill="none" stroke="var(--accent-amber)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {env && (
        <svg viewBox={`0 0 ${W} ${H}`} className="flex-1 min-w-0 h-[34px]" preserveAspectRatio="none">
          <path d={`${toPath(env)} L${W} ${H - 2} L0 ${H - 2} Z`} fill="var(--accent-amber)" fillOpacity={0.15} />
          <path d={toPath(env)} fill="none" stroke="var(--accent-amber)" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
    </div>
  );
};
