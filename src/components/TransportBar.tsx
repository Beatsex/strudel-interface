import React, { useEffect, useRef, useState } from 'react';
import {
  Code2,
  Download,
  Play,
  Repeat,
  Sliders,
  Square,
  Upload,
  Waves,
} from 'lucide-react';
import { strudelEngine } from '../engine/strudelEngine';
import { PRESET_PROJECTS } from '../store/presets';
import { useProjectStore } from '../store/useProjectStore';
import { isValidProjectDocument } from '../types/project';

interface TransportBarProps {
  isPlaying: boolean;
  samplesLoaded: boolean;
  evalError: string | null;
  loopLength: number;
  onPlay: () => void;
  onStop: () => void;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  isPlaying,
  samplesLoaded,
  evalError,
  loopLength,
  onPlay,
  onStop,
}) => {
  const project = useProjectStore((s) => s.project);
  const showCodeInspector = useProjectStore((s) => s.showCodeInspector);
  const showMixer = useProjectStore((s) => s.showMixer);
  const setBpm = useProjectStore((s) => s.setBpm);
  const toggleLoop = useProjectStore((s) => s.toggleLoop);
  const setLoopRange = useProjectStore((s) => s.setLoopRange);
  const loadPreset = useProjectStore((s) => s.loadPreset);
  const importProject = useProjectStore((s) => s.importProject);
  const toggleCodeInspector = useProjectStore((s) => s.toggleCodeInspector);
  const toggleMixer = useProjectStore((s) => s.toggleMixer);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const effectiveStart = project.loopEnabled ? project.loopStart : 0;
  const formatClock = (cycle: number) => {
    const wrappedCycle = loopLength > 0 ? cycle % loopLength : 0;
    const currentBarFloat = effectiveStart + wrappedCycle;
    const barNumber = Math.floor(currentBarFloat) + 1;
    const beatNumber = Math.floor((currentBarFloat % 1) * project.beatsPerCycle) + 1;
    const subBeat = Math.floor((((currentBarFloat % 1) * project.beatsPerCycle) % 1) * 4) + 1;
    return `${String(barNumber).padStart(2, '0')}:${beatNumber}:${subBeat}`;
  };

  const [clockText, setClockText] = useState(() => formatClock(0));

  // Subscribe directly to telemetry: draw oscilloscope canvas imperatively (0 React re-renders)
  // and update clockText only when the displayed Bar:Beat:Sub string changes.
  useEffect(() => {
    let lastText = '';
    const drawScope = (wave: Float32Array | null, playing: boolean) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (!playing || !wave || wave.length === 0) return;

      ctx.strokeStyle = '#22d3ee';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      const step = Math.max(1, Math.floor(wave.length / w));
      for (let x = 0; x < w; x++) {
        const sample = wave[Math.min(wave.length - 1, x * step)] ?? 0;
        const y = h / 2 - Math.max(-1, Math.min(1, sample * 0.7)) * (h * 0.42);
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    };

    drawScope(null, false);
    const resetText = formatClock(0);
    lastText = resetText;
    setClockText(resetText);

    return strudelEngine.subscribeTelemetry((frame) => {
      drawScope(frame.masterWave, frame.isPlaying);
      const nextText = formatClock(frame.cycle);
      if (nextText !== lastText) {
        lastText = nextText;
        setClockText(nextText);
      }
    });
  }, [effectiveStart, loopLength, project.beatsPerCycle]);

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.patchcycle.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportJson = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed: unknown = JSON.parse(String(reader.result));
        if (!isValidProjectDocument(parsed)) {
          setImportError('Invalid PatchCycle JSON file');
          return;
        }
        setImportError(null);
        importProject(parsed);
      } catch {
        setImportError('Could not parse JSON file');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <header className="h-12 shrink-0 bg-[#11151d] border-b border-[#1f2633] px-3 flex items-center justify-between gap-3 select-none">
      {/* Left: Brand & Presets */}
      <div className="flex items-center gap-3 min-w-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-md bg-gradient-to-br from-cyan-400/20 to-violet-500/20 border border-cyan-400/40 flex items-center justify-center shadow-inner">
            <Waves className="w-4 h-4 text-cyan-300" />
          </div>
          <div className="leading-tight">
            <div className="text-xs font-semibold tracking-wider text-slate-100 uppercase">
              PatchCycle
            </div>
            <div className="text-[10px] text-slate-400">
              Powered by Strudel
            </div>
          </div>
        </div>

        <div className="h-5 w-px bg-[#222a38]" />

        <select
          aria-label="Load Preset Project"
          value={PRESET_PROJECTS.some((p) => p.id === project.id) ? project.id : 'custom'}
          onChange={(e) => {
            if (e.target.value !== 'custom') {
              setImportError(null);
              loadPreset(e.target.value);
            }
          }}
          className="bg-[#181e29] border border-[#2a3345] text-xs text-slate-200 rounded px-2 py-1 focus:outline-none focus:border-cyan-400 cursor-pointer"
        >
          {PRESET_PROJECTS.map((p) => (
            <option key={p.id} value={p.id}>
              Preset: {p.name}
            </option>
          ))}
          {!PRESET_PROJECTS.some((p) => p.id === project.id) && (
            <option value="custom">{project.name}</option>
          )}
        </select>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleExportJson}
            title="Save project JSON"
            className="p-1.5 rounded bg-[#181e29] hover:bg-[#232b3b] border border-[#263042] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            title="Import project JSON"
            className="p-1.5 rounded bg-[#181e29] hover:bg-[#232b3b] border border-[#263042] text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            onChange={handleImportJson}
            className="hidden"
          />
          {importError && (
            <button
              type="button"
              onClick={() => setImportError(null)}
              title="Click to dismiss"
              className="ml-1 px-2 py-0.5 rounded text-[10px] bg-rose-500/20 text-rose-200 border border-rose-500/40 cursor-pointer"
            >
              {importError} ×
            </button>
          )}
        </div>
      </div>

      {/* Center: Transport, BPM, Bar:Beat LCD, Loop */}
      <div className="flex items-center gap-2.5">
        <div className="flex items-center bg-[#0c0f15] border border-[#232b3b] rounded-md p-0.5 gap-0.5">
          <button
            type="button"
            onClick={isPlaying ? onStop : onPlay}
            title={isPlaying ? 'Stop (Space)' : 'Play (Space)'}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
              isPlaying
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                : 'bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40'
            }`}
          >
            {isPlaying ? <Square className="w-3.5 h-3.5 fill-current" /> : <Play className="w-3.5 h-3.5 fill-current" />}
            <span>{isPlaying ? 'STOP' : 'PLAY'}</span>
          </button>
        </div>

        {/* BPM */}
        <div className="flex items-center gap-1.5 bg-[#0c0f15] border border-[#232b3b] rounded-md px-2 py-1">
          <span className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">BPM</span>
          <input
            type="number"
            min={30}
            max={240}
            value={project.bpm}
            onChange={(e) => setBpm(Number(e.target.value) || 120)}
            className="w-12 bg-transparent text-xs font-mono font-semibold text-cyan-300 text-right focus:outline-none"
          />
        </div>

        {/* Bar:Beat:Sub LCD */}
        <div className="flex items-center gap-1.5 bg-[#090c11] border border-[#232b3b] rounded-md px-2.5 py-1 font-mono text-xs">
          <span className={`w-1.5 h-1.5 rounded-full ${isPlaying ? 'bg-emerald-400 animate-pulse' : 'bg-slate-600'}`} />
          <span className="text-slate-100 tabular-nums">{clockText}</span>
        </div>

        {/* Loop toggle & range */}
        <div className="flex items-center gap-1 bg-[#0c0f15] border border-[#232b3b] rounded-md px-1.5 py-0.5">
          <button
            type="button"
            onClick={toggleLoop}
            title="Toggle Loop Range"
            className={`p-1 rounded transition-colors cursor-pointer ${
              project.loopEnabled
                ? 'bg-cyan-500/20 text-cyan-300'
                : 'text-slate-500 hover:text-slate-300'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
          <span className="text-[10px] font-mono text-slate-400">
            <input
              type="number"
              min={1}
              max={project.loopEnd}
              value={project.loopStart + 1}
              onChange={(e) => setLoopRange((Number(e.target.value) || 1) - 1, project.loopEnd)}
              className="w-7 bg-transparent text-slate-200 text-center focus:outline-none"
            />
            –
            <input
              type="number"
              min={project.loopStart + 1}
              max={project.totalBars}
              value={project.loopEnd}
              onChange={(e) => setLoopRange(project.loopStart, Number(e.target.value) || 8)}
              className="w-7 bg-transparent text-slate-200 text-center focus:outline-none"
            />
          </span>
        </div>
      </div>

      {/* Right: Master Scope, Status & Panel Toggles */}
      <div className="flex items-center gap-2">
        <div className="hidden lg:flex items-center gap-2 bg-[#090c11] border border-[#222a38] rounded px-1.5 py-0.5">
          <canvas ref={canvasRef} width={96} height={24} className="block" />
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              evalError
                ? 'bg-rose-500/20 text-rose-300'
                : samplesLoaded
                  ? 'bg-emerald-500/10 text-emerald-400'
                  : 'bg-slate-800 text-slate-400'
            }`}
            title={evalError ?? (samplesLoaded ? 'AudioWorklets & Drum Samples Loaded' : 'Built-in Synths Ready')}
          >
            {evalError ? 'ERR' : samplesLoaded ? 'KIT' : 'SYNTH'}
          </span>
        </div>

        <button
          type="button"
          onClick={toggleMixer}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
            showMixer
              ? 'bg-[#1e2636] text-cyan-300 border-cyan-500/40'
              : 'bg-[#151a24] text-slate-400 border-[#252e3f] hover:text-slate-200'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Mixer</span>
        </button>

        <button
          type="button"
          onClick={toggleCodeInspector}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
            showCodeInspector
              ? 'bg-[#1e2636] text-cyan-300 border-cyan-500/40'
              : 'bg-[#151a24] text-slate-400 border-[#252e3f] hover:text-slate-200'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Strudel</span>
        </button>
      </div>
    </header>
  );
};
