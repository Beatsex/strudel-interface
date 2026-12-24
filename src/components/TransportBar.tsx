import React, { useEffect, useRef, useState } from 'react';
import { openProjectFile, readLiveFolder } from '../platform/openProjectFile';
import { pickFolder } from '../platform/readFolder';
import { chooseLiveSet } from './LiveSetChooser';
import { saveProjectFile } from '../platform/saveProjectFile';
import {
  AudioLines,
  Code2,
  Download,
  FolderOpen,
  FastForward,
  Loader2,
  Play,
  Rewind,
  SkipBack,
  Repeat,
  Sliders,
  Square,
  Upload,
} from 'lucide-react';
import { strudelEngine } from '../engine/strudelEngine';
import { UndoRedoButtons } from './UndoRedoButtons';
import { PRESET_PROJECTS } from '../store/presets';
import { signatureLabel, formatPosition, TIME_SIGNATURES, type TimeSignature } from '../compiler/timeSignature';
import { useProjectStore } from '../store/useProjectStore';
import { ProjectsPopover } from './ProjectsPopover';
import { MidiLearnButton } from './MidiLearnButton';
import { SamplesPopover } from './SamplesPopover';
import { tr, trMessage } from '../i18n';

const LOGO = new URL('../../docs/logo.svg', import.meta.url).href;

interface TransportBarProps {
  isPlaying: boolean;
  samplesLoaded: boolean;
  evalError: string | null;
  loopLength: number;
  onPlay: () => void;
  onStop: () => void;
  isExporting: boolean;
  onExportWav: () => Promise<void>;
}

export const TransportBar: React.FC<TransportBarProps> = ({
  isPlaying,
  samplesLoaded,
  evalError,
  loopLength,
  onPlay,
  onStop,
  isExporting,
  onExportWav,
}) => {
  const project = useProjectStore((s) => s.project);
  const showCodeInspector = useProjectStore((s) => s.showCodeInspector);
  const showMixer = useProjectStore((s) => s.showMixer);
  const setBpm = useProjectStore((s) => s.setBpm);
  const setTimeSignature = useProjectStore((s) => s.setTimeSignature);
  const toggleLoop = useProjectStore((s) => s.toggleLoop);
  const setLoopRange = useProjectStore((s) => s.setLoopRange);
  const loadPreset = useProjectStore((s) => s.loadPreset);
  const newEmptyProject = useProjectStore((s) => s.newEmptyProject);
  const importProject = useProjectStore((s) => s.importProject);
  const importMidi = useProjectStore((s) => s.importMidi);
  const toggleCodeInspector = useProjectStore((s) => s.toggleCodeInspector);
  const toggleMixer = useProjectStore((s) => s.toggleMixer);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const effectiveStart = project.loopEnabled ? project.loopStart : 0;
  const formatClock = (cycle: number) => {
    const wrappedCycle = loopLength > 0 ? cycle % loopLength : 0;
    return formatPosition(effectiveStart + wrappedCycle, project);
  };

  const signature = signatureLabel(project);
  const wavLabel = isExporting ? tr('Rendering…') : tr('Export WAV ({0} bars)', loopLength);
  const hasLocalFiles = (project.customSamples ?? []).some((s) => s.kind === 'file');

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

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();

      if (!playing || !wave || wave.length === 0) return;

      ctx.strokeStyle = '#f59e0b';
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
  }, [effectiveStart, loopLength, signature]);

  const handleExportJson = () => {
    saveProjectFile(project).catch(() => setFileError(tr('Could not save project file')));
  };

  const handleExportWav = () => {
    setFileError(null);
    onExportWav().catch((err) => setFileError(trMessage(err instanceof Error ? err.message : String(err))));
  };

  const handleImportJson = () => {
    openProjectFile()
      .then((result) => {
        if (!result) return;
        if ('error' in result) {
          setFileError(trMessage(result.error));
          return;
        }
        setFileError(null);
        if ('midi' in result) importMidi(result.midi);
        else importProject(result.doc);
      })
      .catch(() => setFileError(tr('Could not open project file')));
  };

  const handleOpenFolder = () => {
    pickFolder()
      // An empty pick is the dialog being cancelled
      .then((files) => (files.length ? readLiveFolder(files, chooseLiveSet) : null))
      .then((result) => {
        if (!result) return;
        if ('error' in result) return setFileError(trMessage(result.error));
        setFileError(null);
        if ('midi' in result) importMidi(result.midi);
      })
      // The error can carry the folder's absolute path
      .catch(() => setFileError(tr('Could not read the project folder')));
  };

  return (
    <header className="h-12 shrink-0 studio-chassis border-b border-transparent px-3 flex items-center justify-between gap-2 min-[1280px]:gap-3 select-none">
      {/* Left: Brand & Presets */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-7 h-7 rounded-md studio-well border border-transparent flex items-center justify-center">
            <img src={LOGO} alt="" className="w-7 h-7" />
          </div>
          {/* Brand text stays for screen readers but frees header width below xl. */}
          <div className="leading-tight sr-only min-[1500px]:not-sr-only">
            <h1 className="text-xs font-semibold text-zinc-100">
              {tr('Strudel Interface')}
            </h1>
          </div>
        </div>

        <div className="hidden min-[1280px]:block h-5 w-px bg-white/10 shrink-0" />

        <select
          id="preset-select"
          aria-label={tr('Load Preset Project')}
          value={PRESET_PROJECTS.some((p) => p.id === project.id) ? project.id : 'custom'}
          onChange={(e) => {
            if (e.target.value === 'custom') return;
            setFileError(null);
            if (e.target.value === 'new-empty') newEmptyProject();
            else loadPreset(e.target.value);
          }}
          className="studio-well border border-white/12 text-xs text-zinc-200 rounded px-2 py-1 focus:outline-none focus:border-amber-400/70 cursor-pointer min-w-[56px] max-w-[190px] truncate"
        >
          <option value="new-empty" className="bg-[var(--surface-2)] text-zinc-100">
            {tr('New empty project')}
          </option>
          {PRESET_PROJECTS.map((p) => (
            <option key={p.id} value={p.id} className="bg-[var(--surface-2)] text-zinc-100">
              {tr('Preset:')} {p.name}
            </option>
          ))}
          {!PRESET_PROJECTS.some((p) => p.id === project.id) && (
            <option value="custom" className="bg-[var(--surface-2)] text-zinc-100">
              {project.name}
            </option>
          )}
        </select>

        <div className="relative flex items-center gap-1 shrink-0">
          <UndoRedoButtons />
          <button
            id="export-json-btn"
            type="button"
            onClick={handleExportJson}
            title={[tr('Save project JSON'), hasLocalFiles && tr('Local audio files are kept in this browser with saved projects. Share links and exported JSON leave the audio out.')].filter(Boolean).join('. ')}
            aria-label={tr('Save project JSON')}
            className="studio-btn p-1.5 rounded text-zinc-300 hover:text-white cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
          </button>
          <button
            id="export-wav-btn"
            type="button"
            onClick={handleExportWav}
            disabled={isExporting}
            title={`${wavLabel}. ${tr('Renders the loop range offline. Playback stops while it renders. MIDI and OSC tracks are not in the file.')}`}
            aria-label={wavLabel}
            className="studio-btn p-1.5 rounded text-zinc-300 enabled:hover:text-white enabled:cursor-pointer"
          >
            {isExporting ? <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" /> : <AudioLines className="w-3.5 h-3.5" />}
          </button>
          <button
            id="import-json-btn"
            type="button"
            onClick={handleImportJson}
            title={tr('Open project JSON, or add tracks from a MIDI file or Ableton Live Set')}
            aria-label={tr('Open project, MIDI file or Live Set')}
            className="studio-btn p-1.5 rounded text-zinc-300 hover:text-white cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleOpenFolder}
            title={tr('Open Live project folder…')}
            aria-label={tr('Open Live project folder…')}
            className="studio-btn p-1.5 rounded text-zinc-300 hover:text-white cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
          </button>
          {fileError && (
            // Below the buttons, where a long message has room
            <div role="alert" className="absolute left-0 top-full mt-2 z-50 w-max max-w-80 rounded bg-[var(--surface-2)] shadow-lg">
              <button
                type="button"
                onClick={() => setFileError(null)}
                title={tr('Click to dismiss')}
                className="px-2 py-1 rounded text-left text-[11px] break-words max-w-full bg-rose-500/20 text-rose-200 border border-rose-500/35 cursor-pointer"
              >
                {fileError} ×
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Center: Transport, BPM, Bar:Beat LCD, Loop */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="flex items-center studio-well border border-transparent rounded-md p-0.5">
          {(
            [
              ['Go to start (Home)', SkipBack, () => strudelEngine.seek(0)],
              ['Back one bar (←)', Rewind, () => strudelEngine.stepBar(-1)],
            ] as const
          ).map(([label, Icon, run]) => (
            <button
              key={label}
              type="button"
              onClick={run}
              aria-label={tr(label)}
              title={tr(label)}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-[var(--surface-3)] cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}
          <button
            id="play-btn"
            type="button"
            onClick={isPlaying ? onStop : onPlay}
            disabled={isExporting}
            title={isPlaying ? tr('Stop (Space)') : tr('Play (Space)')}
            className={`flex items-center gap-1.5 px-3 py-1 rounded text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default ${
              isPlaying
                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/35'
                : 'bg-amber-500 hover:bg-amber-400 text-zinc-950 border border-amber-300/40'
            }`}
          >
            {isPlaying ? <Square className="w-3 h-3 fill-current" /> : <Play className="w-3 h-3 fill-current" />}
            <span>{isPlaying ? tr('Stop') : tr('Play')}</span>
          </button>
          <button
            type="button"
            onClick={() => strudelEngine.stepBar(1)}
            aria-label={tr('Forward one bar (→)')}
            title={tr('Forward one bar (→)')}
            className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-[var(--surface-3)] cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
          >
            <FastForward className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* BPM & time signature */}
        <div className="flex items-center gap-1.5 studio-well border border-transparent rounded-md px-2 py-1">
          <label htmlFor="bpm-input" className="text-[10px] font-semibold text-zinc-400">
            {tr('BPM')}
          </label>
          <input
            id="bpm-input"
            type="number"
            min={30}
            max={240}
            value={project.bpm}
            onChange={(e) => setBpm(Number(e.target.value) || 120)}
            className="w-11 bg-transparent text-xs font-mono font-semibold text-amber-300 text-right focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded-sm tabular-nums"
          />
          <select
            id="time-signature-select"
            aria-label={tr('Time signature')}
            title={tr('Time signature')}
            value={signature}
            onChange={(e) => setTimeSignature(e.target.value as TimeSignature)}
            className="bg-transparent text-xs font-mono font-semibold text-amber-300 focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded-sm cursor-pointer"
          >
            {[...new Set<string>([...TIME_SIGNATURES, signature])].map((s) => (
              <option key={s} value={s} className="bg-[var(--surface-2)] text-zinc-100">
                {s}
              </option>
            ))}
          </select>
        </div>

        {/* Bar:Beat:Sub LCD */}
        <div className="flex items-center gap-1.5 studio-well border border-transparent rounded-md px-2.5 py-1 font-mono text-xs">
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isPlaying ? 'bg-emerald-400' : 'bg-zinc-600'
            }`}
          />
          <span className="text-zinc-100 tabular-nums">{clockText}</span>
        </div>

        {/* Loop toggle & range */}
        <div className="flex items-center gap-1 studio-well border border-transparent rounded-md px-1.5 py-0.5 whitespace-nowrap shrink-0">
          <button
            id="loop-toggle-btn"
            type="button"
            onClick={toggleLoop}
            title={tr('Toggle Loop Range')}
            className={`p-1 rounded transition-colors cursor-pointer ${
              project.loopEnabled
                ? 'bg-amber-500/20 text-amber-300'
                : 'text-zinc-500 hover:text-zinc-300'
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
          </button>
          <div className="flex items-center text-[11px] font-mono text-zinc-400 whitespace-nowrap">
            <input
              id="loop-start-input"
              aria-label={tr('Loop start bar')}
              type="number"
              min={1}
              max={project.loopEnd}
              value={project.loopStart + 1}
              onChange={(e) => setLoopRange((Number(e.target.value) || 1) - 1, project.loopEnd)}
              className="w-7 bg-transparent text-zinc-200 text-center focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded-sm tabular-nums"
            />
            <span className="text-zinc-500">–</span>
            <input
              id="loop-end-input"
              aria-label={tr('Loop end bar')}
              type="number"
              min={project.loopStart + 1}
              max={project.totalBars}
              value={project.loopEnd}
              onChange={(e) => setLoopRange(project.loopStart, Number(e.target.value) || 8)}
              className="w-7 bg-transparent text-zinc-200 text-center focus:outline-none focus-visible:ring-1 focus-visible:ring-amber-400 rounded-sm tabular-nums"
            />
          </div>
        </div>
      </div>

      {/* Right: Master Scope, Status & Panel Toggles */}
      <div className="flex items-center gap-1.5 shrink-0">
        {/* The scope needs room, but an error must show at every width. */}
        <div className={`${evalError ? 'flex' : 'hidden min-[1680px]:flex'} items-center gap-2 studio-well rounded px-1.5 py-0.5`}>
          <canvas ref={canvasRef} width={88} height={22} className="hidden min-[1680px]:block" />
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded ${
              evalError
                ? 'bg-rose-500/20 text-rose-300'
                : samplesLoaded
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-white/5 text-zinc-400'
            }`}
            title={evalError ?? (samplesLoaded ? tr('AudioWorklets & Drum Samples Loaded') : tr('Built-in Synths Ready'))}
          >
            {evalError ? tr('Error') : samplesLoaded ? tr('Samples loaded') : tr('Synths only')}
          </span>
        </div>

        <ProjectsPopover />
        <SamplesPopover />

        <MidiLearnButton />

        <button
          id="mixer-toggle-btn"
          type="button"
          title={tr('Mixer')}
          aria-pressed={showMixer}
          onClick={toggleMixer}
          className={`flex items-center gap-1.5 px-1.5 min-[1500px]:px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
            showMixer
              ? 'bg-white/10 text-amber-300 border-white/20'
              : 'studio-btn text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span className="hidden min-[1500px]:inline">{tr('Mixer')}</span>
        </button>

        <button
          id="strudel-toggle-btn"
          type="button"
          title={tr('Strudel code')}
          aria-pressed={showCodeInspector}
          onClick={toggleCodeInspector}
          className={`flex items-center gap-1.5 px-1.5 min-[1500px]:px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
            showCodeInspector
              ? 'bg-white/10 text-amber-300 border-white/20'
              : 'studio-btn text-zinc-400 hover:text-zinc-100'
          }`}
        >
          <Code2 className="w-3.5 h-3.5" />
          <span className="hidden min-[1500px]:inline">{tr('Strudel')}</span>
        </button>
      </div>
    </header>
  );
};
