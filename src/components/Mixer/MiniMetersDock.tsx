import React, { useEffect, useRef } from 'react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTheme } from '../../theme';
import { avgDb, correlation, dbToUnit, formatMeterDb, freqToUnit, holdPeak, peakRms, toDb, unitToBin } from './meterMath';

const READOUT_MS = 80; // ~12 Hz text updates
const SPEC_LO = -90;
const SPEC_HI = -10;

interface Colors {
  accent: string;
  text: string;
  muted: string;
  well: string;
  border: string;
}

function readColors(): Colors {
  const cs = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  return {
    accent: v('--accent-amber', '#fa0'),
    text: v('--text-secondary', '#ccc'),
    muted: v('--text-muted', '#888'),
    well: v('--surface-well', '#111'),
    border: v('--border-subtle', '#333'),
  };
}

/** Size a canvas to its CSS box at device resolution and return its 2D context in CSS pixels. */
function fit(canvas: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (w === 0 || h === 0) return null;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

/**
 * Waveform, log spectrum and stereometer of the real master output. One requestAnimationFrame loop
 * draws straight to the canvases: no React state changes per frame; the text readout writes to the DOM at ~12 Hz.
 */
export const MiniMetersDock: React.FC = () => {
  const theme = useTheme();
  const waveRef = useRef<HTMLCanvasElement>(null);
  const specRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<HTMLCanvasElement>(null);
  const readoutRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const colors = readColors(); // re-read when the theme changes (effect re-runs)
    const N = 2048;
    const l = new Float32Array(N);
    const r = new Float32Array(N);
    const fl = new Float32Array(N / 2);
    const fr = new Float32Array(N / 2);
    let peaks = new Float32Array(0); // spectrum peak-hold per pixel column (dB)
    let wave: Float32Array = new Float32Array(0); // ring buffer: [maxL, maxR] per column
    let waveHead = 0;
    let corr = 1;
    let lastText = 0;
    let lastT = performance.now();
    let raf = 0;
    const hold = { pl: 0, pr: 0 };

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const tap = strudelEngine.getMasterTap();
      const live = tap !== null;
      if (tap && live) {
        tap.left.getFloatTimeDomainData(l);
        tap.right.getFloatTimeDomainData(r);
        tap.left.getFloatFrequencyData(fl);
        tap.right.getFloatFrequencyData(fr);
      } else {
        l.fill(0);
        r.fill(0);
        fl.fill(-Infinity);
        fr.fill(-Infinity);
      }
      const pl = peakRms(l);
      const pr = peakRms(r);
      if (live) corr += (correlation(l, r) - corr) * Math.min(1, dt * 8);
      else corr = 1;

      // a) scrolling waveform
      const wv = waveRef.current && fit(waveRef.current);
      if (wv) {
        const { ctx, w, h } = wv;
        const cols = Math.max(1, Math.floor(w));
        if (wave.length !== cols * 2) {
          wave = new Float32Array(cols * 2);
          waveHead = 0;
        }
        wave[waveHead * 2] = pl.peak;
        wave[waveHead * 2 + 1] = pr.peak;
        waveHead = (waveHead + 1) % cols;
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        const mid = h / 2;
        ctx.fillStyle = colors.accent;
        for (let x = 0; x < cols; x++) {
          const i = ((waveHead + x) % cols) * 2;
          const up = Math.min(1, wave[i]) * (mid - 1);
          const down = Math.min(1, wave[i + 1]) * (mid - 1);
          ctx.fillRect(x, mid - up, 1, up);
          ctx.fillRect(x, mid, 1, down);
        }
        ctx.fillStyle = colors.border;
        ctx.fillRect(0, mid, w, 1);
      }

      // b) log spectrum with peak hold
      const sp = specRef.current && fit(specRef.current);
      if (sp) {
        const { ctx, w, h } = sp;
        const cols = Math.max(1, Math.floor(w));
        if (peaks.length !== cols) peaks = new Float32Array(cols).fill(SPEC_LO);
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        const sr = tap?.sampleRate ?? 48000;
        const bins = N / 2;
        ctx.fillStyle = colors.accent;
        ctx.globalAlpha = 0.55;
        for (let x = 0; x < cols; x++) {
          const b0 = Math.min(bins - 1, Math.max(0, unitToBin(x / cols, sr, N)));
          const b1 = Math.min(bins - 1, Math.max(b0, unitToBin((x + 1) / cols, sr, N)));
          let db = SPEC_LO;
          for (let b = Math.floor(b0); b <= Math.ceil(b1) && b < bins; b++) {
            const v = avgDb(Math.max(SPEC_LO, fl[b]), Math.max(SPEC_LO, fr[b]));
            if (v > db) db = v;
          }
          peaks[x] = holdPeak(peaks[x], db, dt);
          const bar = dbToUnit(db, SPEC_LO, SPEC_HI) * h;
          ctx.fillRect(x, h - bar, 1, bar);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = colors.text;
        for (let x = 0; x < cols; x++) {
          const y = h - dbToUnit(peaks[x], SPEC_LO, SPEC_HI) * h;
          ctx.fillRect(x, y, 1, 1);
        }
        ctx.fillStyle = colors.muted;
        ctx.font = '9px sans-serif';
        for (const f of [100, 1000, 10000]) {
          const x = freqToUnit(f) * cols;
          ctx.fillRect(x, 0, 1, h);
          ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), x + 2, h - 2);
        }
      }

      // c) stereometer: M/S Lissajous rotated 45 degrees, trail via fading
      const sc = scopeRef.current && fit(scopeRef.current);
      if (sc) {
        const { ctx, w, h } = sc;
        ctx.globalAlpha = live ? 0.22 : 1;
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        const cx = w / 2;
        const cy = (h - 6) / 2;
        const rad = Math.min(cx, cy) - 2;
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx, cy + rad);
        ctx.moveTo(cx - rad, cy);
        ctx.lineTo(cx + rad, cy);
        ctx.stroke();
        if (live) {
          ctx.fillStyle = colors.accent;
          for (let i = 0; i < N; i += 2) {
            const side = (l[i] - r[i]) * Math.SQRT1_2;
            const mid = (l[i] + r[i]) * Math.SQRT1_2;
            ctx.fillRect(cx + Math.max(-1, Math.min(1, side)) * rad, cy - Math.max(-1, Math.min(1, mid)) * rad, 1.5, 1.5);
          }
        }
        // correlation bar: -1 .. +1
        const by = h - 5;
        ctx.fillStyle = colors.border;
        ctx.fillRect(2, by, w - 4, 3);
        ctx.fillStyle = corr < 0 ? '#e5484d' : colors.accent;
        const zx = w / 2;
        const px = 2 + ((corr + 1) / 2) * (w - 4);
        ctx.fillRect(Math.min(zx, px), by, Math.abs(px - zx), 3);
      }

      // d) text readout, throttled
      if (now - lastText >= READOUT_MS) {
        lastText = now;
        hold.pl = Math.max(pl.peak, hold.pl * 0.9);
        hold.pr = Math.max(pr.peak, hold.pr * 0.9);
        const el = readoutRef.current;
        if (el) {
          el.textContent =
            `RMS  L ${formatMeterDb(toDb(pl.rms))}  R ${formatMeterDb(toDb(pr.rms))} dBFS\n` +
            `Peak L ${formatMeterDb(toDb(hold.pl))}  R ${formatMeterDb(toDb(hold.pr))} dB\n` +
            `Phase ${corr >= 0 ? '+' : '−'}${Math.abs(corr).toFixed(2)}`;
        }
      }
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [theme]);

  return (
    <section
      aria-label="MiniMeters"
      className="h-[84px] shrink-0 flex gap-2 p-1.5 bg-[var(--surface-1)] border-b border-[var(--border-subtle)] select-none"
    >
      <canvas ref={waveRef} aria-label="Waveform" className="flex-1 min-w-0 h-full rounded-sm" />
      <canvas ref={specRef} aria-label="Spectrum" className="flex-[2] min-w-0 h-full rounded-sm" />
      <canvas ref={scopeRef} aria-label="Stereometer and phase correlation" className="w-[96px] h-full shrink-0 rounded-sm" />
      <div
        ref={readoutRef}
        className="w-[172px] shrink-0 font-mono text-[10px] leading-4 tabular-nums whitespace-pre text-[var(--text-secondary)]"
      />
    </section>
  );
};
