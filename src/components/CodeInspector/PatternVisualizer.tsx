import React, { useEffect, useRef, useState } from 'react';
import { drawPianoroll } from '@strudel/draw';
import { getAnalyzerData } from '@strudel/webaudio';
import { showHydra } from '../../engine/hydraView';
import { strudelEngine } from '../../engine/strudelEngine';
import { tr } from '../../i18n';

export type VisualMode = 'pianoroll' | 'punchcard' | 'spectrum' | 'hydra';

interface PatternVisualizerProps {
  isPlaying: boolean;
  trackIds: string[];
  hydraCode: string;
}

const MODES: Array<{ value: VisualMode; label: string }> = [
  { value: 'pianoroll', label: 'Pianoroll' },
  { value: 'punchcard', label: 'Punchcard' },
  { value: 'spectrum', label: 'Spectrum' },
  { value: 'hydra', label: 'Hydra' },
];

/** Lookbehind/lookahead in cycles drawn around the playhead. */
const DRAW_TIME: [number, number] = [-2, 2];

function drawSpectrum(ctx: CanvasRenderingContext2D, trackIds: string[]): void {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  let sum: Float32Array | null = null;
  let count = 0;
  for (const id of trackIds) {
    try {
      const data = getAnalyzerData('frequency', id);
      if (!data || data.length === 0) continue;
      if (!sum) sum = new Float32Array(data.length);
      for (let i = 0; i < data.length && i < sum.length; i++) {
        // dB to linear power so tracks add up, converted back below
        sum[i] += Math.pow(10, data[i] / 10);
      }
      count += 1;
    } catch {
      // Analyser not allocated yet for this track
    }
  }
  if (!sum || count === 0) return;
  const bins = Math.floor(sum.length / 2);
  const barW = w / bins;
  ctx.fillStyle = '#e3b23c';
  for (let i = 0; i < bins; i++) {
    const db = 10 * Math.log10(sum[i] || 1e-12);
    const norm = Math.max(0, Math.min(1, (db + 100) / 80));
    const barH = norm * h;
    ctx.fillRect(i * barW, h - barH, Math.max(1, barW - 0.5), barH);
  }
}

/**
 * Live visual feedback for the running pattern: Strudel's pianoroll/punchcard painters,
 * a summed spectrum of all track analysers, or the Hydra canvas when the project has Hydra code.
 */
export const PatternVisualizer: React.FC<PatternVisualizerProps> = ({ isPlaying, trackIds, hydraCode }) => {
  const [mode, setMode] = useState<VisualMode>('pianoroll');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hydraHostRef = useRef<HTMLDivElement | null>(null);
  const [hydraError, setHydraError] = useState<string | null>(null);

  // Draw loop for canvas-based modes
  useEffect(() => {
    if (mode === 'hydra') return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const resize = () => {
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(canvas.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    let raf = 0;
    const tick = () => {
      if (mode === 'spectrum') {
        drawSpectrum(ctx, trackIds);
      } else {
        const pattern = strudelEngine.getPattern();
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (pattern) {
          const time = strudelEngine.nowCycle();
          try {
            const haps = pattern
              .queryArc(time + DRAW_TIME[0], time + DRAW_TIME[1])
              .filter((hap) => hap.hasOnset());
            drawPianoroll({
              ctx,
              time,
              haps,
              drawTime: DRAW_TIME,
              fold: mode === 'punchcard' ? 1 : 0,
              autorange: 1,
              labels: mode === 'punchcard' ? 1 : 0,
              inactive: '#8a8f87',
              active: '#ECE4CF',
              playheadColor: '#E0452B',
            });
          } catch {
            // Pattern can throw mid hot-swap; skip this frame
          }
        }
      }
      if (isPlaying) raf = requestAnimationFrame(tick);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [mode, isPlaying, trackIds]);

  // Typing restarts the sketch only after a short pause
  useEffect(() => {
    const host = hydraHostRef.current;
    if (mode !== 'hydra' || !host || !hydraCode.trim()) return;
    let hide = () => {};
    const timer = window.setTimeout(() => (hide = showHydra(host, hydraCode, setHydraError)), 400);
    return () => {
      window.clearTimeout(timer);
      hide();
      setHydraError(null);
    };
  }, [mode, hydraCode]);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center studio-well border border-transparent rounded p-0.5 self-start">
        {MODES.map((m) => (
          <button
            key={m.value}
            type="button"
            onClick={() => setMode(m.value)}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              mode === m.value ? 'bg-white/12 text-amber-300' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr(m.label)}
          </button>
        ))}
      </div>
      <div className="h-[150px] rounded border border-transparent bg-[#2A2925] overflow-hidden relative">
        {mode === 'hydra' ? (
          <div ref={hydraHostRef} className="w-full h-full">
            {!hydraCode.trim() && (
              <div className="absolute inset-0 flex items-center justify-center p-3 text-center text-[10px] text-zinc-400">
                {tr('Pick a sketch or write Hydra code below to see it here.')}
              </div>
            )}
          </div>
        ) : (
          <canvas ref={canvasRef} className="w-full h-full block" />
        )}
        {!isPlaying && mode !== 'hydra' && (
          <div className="absolute inset-0 flex items-center justify-center text-[10px] text-zinc-500 pointer-events-none">
            {tr('Press Play to see the pattern')}
          </div>
        )}
      </div>
      {mode === 'hydra' && (
        <div className="flex items-start justify-between gap-2">
          <span role="status" className="text-[10px] text-rose-300 break-words min-w-0">
            {hydraError && tr('Hydra: {0}', hydraError)}
          </span>
          <button
            type="button"
            title={tr('Esc leaves full screen')}
            onClick={() => void hydraHostRef.current?.requestFullscreen()}
            className="studio-btn shrink-0 px-2 py-0.5 rounded text-[10px] font-medium text-zinc-200 cursor-pointer"
          >
            {tr('Full screen')}
          </button>
        </div>
      )}
    </div>
  );
};
