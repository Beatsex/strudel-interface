import React, { useEffect, useRef } from 'react';
import { METER_FFT_SIZE } from '../../engine/stripAnalyzers';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTheme } from '../../theme';
import { DB_FLOOR, avgDb, correlation, dbToUnit, formatMeterDb, freqToUnit, holdPeak, peakRms, toDb, unitToBin } from '../../engine/meterMath';
import { tr } from '../../i18n';
import { METER_PRESETS, useViewStore } from '../../store/useViewStore';

const SPEC_LO = -84;
const SPEC_HI = -6;
/** Spectrum tilt in dB per octave around 1 kHz, so a balanced mix reads roughly flat (as analyzers do). */
const TILT = 4.5;
const METER_LO = -48;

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

/** Any CSS colour with an alpha, via the canvas' own colour parser (it normalises to #rrggbb). */
function withAlpha(ctx: CanvasRenderingContext2D, color: string, alpha: number): string {
  ctx.fillStyle = '#000';
  ctx.fillStyle = color;
  const hex = String(ctx.fillStyle);
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m ? `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})` : hex;
}

/**
 * Colour of one waveform column from its band energies: lows red, mids green, highs blue,
 * normalised so the strongest band is at full brightness.
 */
export function bandColor(low: number, mid: number, high: number): [number, number, number] {
  const m = Math.max(low, mid, high, 1e-12);
  const c = (v: number) => Math.round(60 + 195 * Math.sqrt(v / m));
  return [c(low), c(mid), c(high)];
}

/** Level meter colour for a dB value: green, then amber from -12 dB, red from -3 dB. */
export function levelColor(db: number): string {
  return db >= -3 ? '#ef4444' : db >= -12 ? '#f59e0b' : '#22c55e';
}

/**
 * Master meters in the style of a standalone analyzer: band-coloured scrolling waveform, tilted log
 * spectrum drawn as a line with a gradient fill and peak hold, a glowing stereometer with phase
 * correlation, and peak/RMS bar meters with a clip latch. One requestAnimationFrame loop draws straight
 * to the canvases; React does not re-render per frame.
 */
export const MiniMetersDock: React.FC = () => {
  const theme = useTheme();
  const presetId = useViewStore((s) => s.meterPreset);
  const { shows, tall } = METER_PRESETS.find((p) => p.id === presetId)!;
  const has = (meter: string) => shows.some((m) => m === meter);
  const waveRef = useRef<HTMLCanvasElement>(null);
  const specRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<HTMLCanvasElement>(null);
  const levelRef = useRef<HTMLCanvasElement>(null);
  const clipRef = useRef<HTMLButtonElement>(null);
  const clipped = useRef(false);

  useEffect(() => {
    const colors = readColors(); // re-read when the theme changes (effect re-runs)
    const N = METER_FFT_SIZE;
    const l = new Float32Array(N);
    const r = new Float32Array(N);
    const fl = new Float32Array(N / 2);
    const fr = new Float32Array(N / 2);
    let peaks = new Float32Array(0); // spectrum peak hold per column (dB)
    let smooth = new Float32Array(0); // spectrum smoothing per column (dB)
    let wave = new Float32Array(0); // ring buffer: [amp, r, g, b] per column
    let waveHead = 0;
    let corr = 1;
    let lastT = performance.now();
    let raf = 0;
    const lvl = { pl: DB_FLOOR, pr: DB_FLOOR, hl: DB_FLOOR, hr: DB_FLOOR, rl: 0, rr: 0 };

    const setClip = (on: boolean) => {
      clipped.current = on;
      const b = clipRef.current;
      if (b) {
        b.dataset.on = on ? '1' : '0';
        b.textContent = on ? 'CLIP' : 'clip';
      }
    };
    setClip(false);
    const clipBtn = clipRef.current;
    const resetClip = () => setClip(false);
    clipBtn?.addEventListener('click', resetClip);

    const draw = (now: number) => {
      raf = requestAnimationFrame(draw);
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const tap = strudelEngine.getMasterTap();
      const live = tap !== null;
      if (tap) {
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
      const sr = tap?.sampleRate ?? 48000;
      const bins = N / 2;
      const hz = sr / N;
      const pl = peakRms(l);
      const pr = peakRms(r);
      if (live) corr += (correlation(l, r) - corr) * Math.min(1, dt * 8);
      else corr = 1;
      if (pl.peak >= 1 || pr.peak >= 1) setClip(true);

      // Band energies for the waveform colour
      let eLow = 0;
      let eMid = 0;
      let eHigh = 0;
      for (let b = 1; b < bins; b++) {
        const f = b * hz;
        const db = Math.max(fl[b], fr[b]);
        if (!Number.isFinite(db)) continue;
        const p = 10 ** (db / 10);
        if (f < 250) eLow += p;
        else if (f < 4000) eMid += p;
        else eHigh += p * 4; // highs carry little energy; weight them so they show
      }

      // a) scrolling waveform, coloured by band
      const wv = waveRef.current && fit(waveRef.current);
      if (wv) {
        const { ctx, w, h } = wv;
        const cols = Math.max(1, Math.floor(w));
        if (wave.length !== cols * 4) {
          wave = new Float32Array(cols * 4);
          waveHead = 0;
        }
        const [cr, cg, cb] = bandColor(eLow, eMid, eHigh);
        wave[waveHead * 4] = Math.max(pl.peak, pr.peak);
        wave[waveHead * 4 + 1] = cr;
        wave[waveHead * 4 + 2] = cg;
        wave[waveHead * 4 + 3] = cb;
        waveHead = (waveHead + 1) % cols;
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        const mid = h / 2;
        ctx.fillStyle = colors.border;
        for (const g of [0.5, 0.25]) {
          ctx.fillRect(0, mid - g * mid, w, 1);
          ctx.fillRect(0, mid + g * mid, w, 1);
        }
        for (let x = 0; x < cols; x++) {
          const i = ((waveHead + x) % cols) * 4;
          const a = Math.min(1, wave[i]) * (mid - 1);
          if (a < 0.3) continue;
          ctx.fillStyle = `rgb(${wave[i + 1]},${wave[i + 2]},${wave[i + 3]})`;
          ctx.fillRect(x, mid - a, 1, a * 2);
        }
      }

      // b) spectrum: tilted, smoothed line with gradient fill and peak hold
      const sp = specRef.current && fit(specRef.current);
      if (sp) {
        const { ctx, w, h } = sp;
        const cols = Math.max(2, Math.floor(w / 2));
        if (peaks.length !== cols) {
          peaks = new Float32Array(cols).fill(SPEC_LO);
          smooth = new Float32Array(cols).fill(SPEC_LO);
        }
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        // grid
        ctx.fillStyle = colors.border;
        ctx.font = '9px ui-monospace, monospace';
        for (const db of [-12, -24, -36, -48, -60, -72]) {
          const y = Math.round(h - dbToUnit(db, SPEC_LO, SPEC_HI) * h) + 0.5;
          ctx.fillRect(0, y, w, 1);
        }
        for (const f of [50, 100, 200, 500, 1000, 2000, 5000, 10000]) {
          ctx.fillRect(Math.round(freqToUnit(f) * w), 0, 1, h);
        }
        ctx.fillStyle = colors.muted;
        for (const f of [100, 1000, 10000]) {
          ctx.fillText(f >= 1000 ? `${f / 1000}k` : String(f), freqToUnit(f) * w + 3, h - 3);
        }
        const ys: number[] = new Array(cols);
        const hs: number[] = new Array(cols);
        for (let x = 0; x < cols; x++) {
          const u0 = x / cols;
          const b0 = Math.min(bins - 1, Math.max(1, unitToBin(u0, sr, N)));
          const b1 = Math.min(bins - 1, Math.max(b0, unitToBin((x + 1) / cols, sr, N)));
          let db = SPEC_LO;
          for (let b = Math.floor(b0); b <= Math.ceil(b1) && b < bins; b++) {
            const v = avgDb(Math.max(SPEC_LO - 20, fl[b]), Math.max(SPEC_LO - 20, fr[b]));
            if (v > db) db = v;
          }
          const f = 40 * (16000 / 40) ** ((x + 0.5) / cols);
          db += TILT * Math.log2(f / 1000);
          // fast attack, slow release
          smooth[x] = db > smooth[x] ? db : smooth[x] + (db - smooth[x]) * Math.min(1, dt * 10);
          peaks[x] = holdPeak(peaks[x], smooth[x], dt, 12);
          ys[x] = h - dbToUnit(smooth[x], SPEC_LO, SPEC_HI) * h;
          hs[x] = h - dbToUnit(peaks[x], SPEC_LO, SPEC_HI) * h;
        }
        const px = (x: number) => ((x + 0.5) / cols) * w;
        const path = (arr: number[]) => {
          ctx.beginPath();
          ctx.moveTo(0, arr[0]);
          for (let x = 0; x < cols - 1; x++) {
            const xm = (px(x) + px(x + 1)) / 2;
            ctx.quadraticCurveTo(px(x), arr[x], xm, (arr[x] + arr[x + 1]) / 2);
          }
          ctx.lineTo(w, arr[cols - 1]);
        };
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, withAlpha(ctx, colors.accent, 0.6));
        grad.addColorStop(1, withAlpha(ctx, colors.accent, 0.03));
        path(ys);
        ctx.lineTo(w, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        ctx.fillStyle = grad;
        ctx.fill();
        path(ys);
        ctx.strokeStyle = colors.accent;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        path(hs);
        ctx.strokeStyle = colors.text;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // c) stereometer: M/S dots with additive glow, correlation bar underneath
      const sc = scopeRef.current && fit(scopeRef.current);
      if (sc) {
        const { ctx, w, h } = sc;
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = live ? 0.35 : 1;
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        ctx.globalAlpha = 1;
        const cx = w / 2;
        const cy = (h - 8) / 2;
        const rad = Math.min(cx, cy) - 3;
        ctx.strokeStyle = colors.border;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(cx - rad, cy);
        ctx.lineTo(cx, cy - rad);
        ctx.lineTo(cx + rad, cy);
        ctx.lineTo(cx, cy + rad);
        ctx.closePath();
        ctx.moveTo(cx, cy - rad);
        ctx.lineTo(cx, cy + rad);
        ctx.stroke();
        if (live) {
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = colors.accent;
          ctx.globalAlpha = 0.35;
          for (let i = 0; i < N; i++) {
            const side = (l[i] - r[i]) * Math.SQRT1_2;
            const m = (l[i] + r[i]) * Math.SQRT1_2;
            ctx.fillRect(cx + Math.max(-1, Math.min(1, side)) * rad - 0.5, cy - Math.max(-1, Math.min(1, m)) * rad - 0.5, 1.2, 1.2);
          }
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
        }
        const by = h - 5;
        ctx.fillStyle = colors.border;
        ctx.fillRect(3, by, w - 6, 3);
        ctx.fillStyle = corr < 0 ? '#ef4444' : corr < 0.3 ? '#f59e0b' : '#22c55e';
        const zx = w / 2;
        const cxp = 3 + ((corr + 1) / 2) * (w - 6);
        ctx.fillRect(Math.min(zx, cxp), by, Math.max(1, Math.abs(cxp - zx)), 3);
      }

      // d) peak / RMS bar meters, L and R, with peak hold
      const lv = levelRef.current && fit(levelRef.current);
      if (lv) {
        const { ctx, w, h } = lv;
        const rise = (prev: number, cur: number, fall: number) => (cur > prev ? cur : Math.max(cur, prev - fall * dt));
        lvl.pl = rise(lvl.pl, toDb(pl.peak), 24);
        lvl.pr = rise(lvl.pr, toDb(pr.peak), 24);
        // RMS averages power over about 300 ms; averaging dB values would read too low
        lvl.rl += (pl.rms ** 2 - lvl.rl) * Math.min(1, dt / 0.3);
        lvl.rr += (pr.rms ** 2 - lvl.rr) * Math.min(1, dt / 0.3);
        const rmsL = toDb(Math.sqrt(lvl.rl));
        const rmsR = toDb(Math.sqrt(lvl.rr));
        lvl.hl = holdPeak(lvl.hl, lvl.pl, dt, 6);
        lvl.hr = holdPeak(lvl.hr, lvl.pr, dt, 6);
        ctx.fillStyle = colors.well;
        ctx.fillRect(0, 0, w, h);
        const top = 2;
        const bottom = h - 12;
        const span = bottom - top;
        const yOf = (db: number) => bottom - dbToUnit(db, METER_LO, 0) * span;
        // scale
        ctx.fillStyle = colors.muted;
        ctx.font = '8px ui-monospace, monospace';
        ctx.textAlign = 'right';
        for (const db of [0, -12, -24, -36]) {
          const y = yOf(db);
          ctx.fillText(String(db), w - 1, y + 3);
          ctx.fillStyle = colors.border;
          ctx.fillRect(0, Math.round(y), w - 16, 1);
          ctx.fillStyle = colors.muted;
        }
        const barW = Math.floor((w - 22) / 2);
        const bars: [number, number, number][] = [
          [lvl.pl, rmsL, lvl.hl],
          [lvl.pr, rmsR, lvl.hr],
        ];
        bars.forEach(([peak, rms, hold], i) => {
          const x = 2 + i * (barW + 2);
          const grad = ctx.createLinearGradient(0, bottom, 0, top);
          grad.addColorStop(0, '#16a34a');
          grad.addColorStop(dbToUnit(-12, METER_LO, 0), '#22c55e');
          grad.addColorStop(dbToUnit(-6, METER_LO, 0), '#f59e0b');
          grad.addColorStop(dbToUnit(-1, METER_LO, 0), '#ef4444');
          // peak: dim full bar; rms: bright inner bar
          ctx.globalAlpha = 0.35;
          ctx.fillStyle = grad;
          ctx.fillRect(x, yOf(peak), barW, bottom - yOf(peak));
          ctx.globalAlpha = 1;
          ctx.fillRect(x, yOf(rms), barW, bottom - yOf(rms));
          ctx.fillStyle = levelColor(hold);
          ctx.fillRect(x, Math.round(yOf(hold)), barW, 2);
        });
        ctx.textAlign = 'center';
        ctx.fillStyle = colors.text;
        ctx.font = '9px ui-monospace, monospace';
        const peakMax = Math.max(lvl.hl, lvl.hr);
        ctx.fillText(`P ${formatMeterDb(peakMax)}`, w / 4, h - 2);
        ctx.fillStyle = colors.muted;
        ctx.fillText(`R ${formatMeterDb(Math.max(rmsL, rmsR))}`, (w * 3) / 4, h - 2);
        ctx.textAlign = 'left';
      }
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      clipBtn?.removeEventListener('click', resetClip);
    };
  }, [theme]);

  return (
    <section
      aria-label={tr('MiniMeters')}
      className={`${tall ? 'h-[min(180px,20vh)]' : 'h-[92px]'} shrink-0 flex gap-1.5 p-1.5 bg-[var(--surface-1)] border-b border-[var(--border-subtle)] select-none`}
    >
      {has('wave') && <canvas ref={waveRef} aria-label={tr('Waveform, coloured by frequency band')} className="flex-[2] min-w-0 h-full rounded-sm" />}
      {has('spectrum') && <canvas ref={specRef} aria-label={tr('Spectrum')} className="flex-[3] min-w-0 h-full rounded-sm" />}
      {has('stereo') && <canvas ref={scopeRef} aria-label={tr('Stereometer and phase correlation')} className={`${tall ? 'w-[180px]' : 'w-[80px]'} h-full shrink-0 rounded-sm`} />}
      <div className="w-[96px] h-full shrink-0 flex flex-col gap-1">
        <canvas ref={levelRef} aria-label={tr('Peak and RMS level in dBFS, left and right')} title={tr('P: peak, R: RMS over 300 ms, both in dBFS')} className="w-full flex-1 min-h-0 rounded-sm" />
        <button
          ref={clipRef}
          type="button"
          title={tr('Turns red when the master clips; click to reset')}
          aria-label={tr('Clip indicator, click to reset')}
          className="h-3.5 rounded-sm text-[11px] font-bold uppercase leading-none tracking-wide cursor-pointer border border-[var(--border-subtle)] text-[var(--text-muted)] data-[on='1']:bg-red-500 data-[on='1']:text-white data-[on='1']:border-red-300"
        />
      </div>
    </section>
  );
};
