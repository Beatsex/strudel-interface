import { fileSlug } from './store/exportSong';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Command, Grid3X3, Radio, Workflow } from 'lucide-react';
import { compileLiveRuntime, compileProject } from './compiler/compileProject';
import { ClipEditorDeck } from './components/ClipEditor/ClipEditorDeck';
import { CommandPalette, OPEN_PALETTE_EVENT } from './components/CommandPalette';
import { KeyboardBar, KeyboardButton } from './components/KeyboardBar';
import { SnapshotSwitch } from './components/SnapshotSwitch';
import { ViewMenu } from './components/ViewMenu';
import { PANEL_DEFAULTS, MIXER_MIN, Splitter, clamp, usePanelSizes, useViewport } from './components/Splitter';
import { SceneLaunchGrid } from './components/Live/SceneLaunchGrid';
import { CodeInspectorDrawer } from './components/CodeInspector/CodeInspectorDrawer';
import { TrackMixerDock } from './components/Mixer/TrackMixerDock';
import { NodePatcher } from './components/NodeEditor/NodePatcher';
import { ArrangementTimeline } from './components/Timeline/ArrangementTimeline';
import { MiniMetersDock } from './components/Mixer/MiniMetersDock';
import { MidiDrop } from './components/MidiDrop';
import { LiveSetChooser } from './components/LiveSetChooser';
import { AutosaveWarning } from './components/AutosaveWarning';
import { HintBar } from './components/HintBar';
import { TransportBar } from './components/TransportBar';
import { liveParams } from './engine/liveParams';
import { strudelEngine } from './engine/strudelEngine';
import { useLiveStore } from './store/useLiveStore';
import { useProjectStore } from './store/useProjectStore';
import { masterOf } from './types/project';
import { useRecordStore } from './store/useRecordStore';
import { useVariationStore, withVariation } from './store/useVariationStore';
import { SmartBrowserDock } from './components/Browser/SmartBrowserDock';
import { BROWSER_WIDTH, useViewStore } from './store/useViewStore';
import { tr, useLanguage } from './i18n';

export const App: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const showCodeInspector = useProjectStore((s) => s.showCodeInspector);
  const showMixer = useProjectStore((s) => s.showMixer);
  const bottomTab = useProjectStore((s) => s.bottomTab);
  const setBottomTab = useProjectStore((s) => s.setBottomTab);
  const structureVersion = useProjectStore((s) => s.structureVersion);

  const [isPlaying, setIsPlaying] = useState(false);
  const [samplesLoaded, setSamplesLoaded] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const liveEnabled = useLiveStore((s) => s.enabled);
  const isRecording = useRecordStore((s) => s.status === 'recording');
  const liveSlots = useLiveStore((s) => s.slots);

  // A variation being tried out is heard and shown in the code, but is not part of the project yet
  const variation = useVariationStore((s) => s.preview);
  const heard = useMemo(() => withVariation(project, variation), [project, variation]);
  const compiled = useMemo(() => compileProject(heard), [heard]);
  const liveCode = useMemo(
    () => (liveEnabled ? compileLiveRuntime(heard, liveSlots) : null),
    [liveEnabled, heard, liveSlots],
  );
  const runtime = liveCode ?? { code: compiled.runtimeCode, clips: compiled.runtimeClips };
  const latestRuntimeRef = useRef(runtime);
  latestRuntimeRef.current = runtime;

  // Keep engine tracked IDs synced for analyser polling
  useEffect(() => {
    strudelEngine.setTrackedIds(project.tracks.map((t) => t.id));
  }, [project.tracks]);

  // Sync live BPM changes immediately without re-eval
  useEffect(() => {
    strudelEngine.setBpm(project.bpm, project.beatsPerCycle);
  }, [project.bpm, project.beatsPerCycle]);

  useEffect(() => {
    strudelEngine.setLoopLength(compiled.loopLength);
  }, [compiled.loopLength]);

  // Keep the audio engine's orbit-to-channel mapping in step with the project
  useEffect(() => {
    strudelEngine.setMultiChannelOrbits(Boolean(project.multiChannelOrbits));
  }, [project.multiChannelOrbits]);

  useEffect(() => {
    strudelEngine.setMaster(masterOf(project));
  }, [project.master]);

  // Subscribe only to coarse status changes (never 60fps telemetry at top-level App)
  useEffect(() => {
    return strudelEngine.subscribeStatus((st) => {
      setIsPlaying(st.isPlaying);
      setSamplesLoaded(st.samplesLoaded);
      setEvalError(st.evalError);
      setIsExporting(st.isExporting);
    });
  }, []);

  // Debounced hot-swap ONLY when structural edits occur while playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => {
      liveParams.syncFromProject(useProjectStore.getState().project);
      void strudelEngine.hotSwap(latestRuntimeRef.current);
    }, 90);
    return () => clearTimeout(timer);
  }, [structureVersion, variation, isPlaying]);

  // Clip launches swap at once (no debounce): the queued bar is only ~0.3 s away
  useEffect(() => {
    if (!isPlaying) return;
    liveParams.syncFromProject(useProjectStore.getState().project);
    void strudelEngine.hotSwap(latestRuntimeRef.current);
  }, [liveEnabled, liveSlots, isPlaying]);

  // Playback restarts at cycle 0, so land pending launches and realign the clips there
  useEffect(() => {
    if (!isPlaying) useLiveStore.getState().settle();
  }, [isPlaying]);

  const handlePlay = useCallback(async () => {
    liveParams.syncFromProject(useProjectStore.getState().project);
    await strudelEngine.play(
      latestRuntimeRef.current,
      project.bpm,
      project.beatsPerCycle,
    );
  }, [project.bpm, project.beatsPerCycle]);

  const handleStop = useCallback(() => {
    strudelEngine.stop();
  }, []);

  const handleExportWav = () => {
    liveParams.syncFromProject(project);
    return strudelEngine.exportWav(compiled.runtimeCode, project.bpm, project.beatsPerCycle, compiled.loopLength, fileSlug(project.name));
  };

  const selectedTrackCompiled = compiled.tracks.find((t) => t.trackId === selectedTrackId);

  const [sizes, setSize] = usePanelSizes();
  const language = useLanguage();
  const showMiniMeters = useViewStore((s) => s.showMiniMeters);
  const showBrowser = useViewStore((s) => s.showBrowser);
  const storedBrowserWidth = useViewStore((s) => s.browserWidth);
  const setBrowserWidth = useViewStore((s) => s.setBrowserWidth);
  const viewport = useViewport();
  // Limits keep every panel usable: the deck below the arrangement and the editing area left of the docks never collapse.
  const arrangementLimits = { min: 140, max: viewport.h - 48 - 400 };
  const browserLimits = { min: BROWSER_WIDTH.min, max: Math.min(BROWSER_WIDTH.max, viewport.w - 560 - 200) };
  const browserWidth = showBrowser ? clamp(storedBrowserWidth, browserLimits.min, browserLimits.max) : 0;
  const codeLimits = { min: 260, max: Math.min(720, viewport.w - 560 - browserWidth - (showMixer ? MIXER_MIN : 0)) };
  const codeWidth = clamp(sizes.code, codeLimits.min, codeLimits.max);
  const mixerLimits = { min: MIXER_MIN, max: Math.min(560, viewport.w - 560 - browserWidth - (showCodeInspector ? codeWidth : 0)) };
  const limits = { arrangement: arrangementLimits, code: codeLimits, mixer: mixerLimits };
  const fit = (name: keyof typeof limits) => clamp(sizes[name], limits[name].min, limits[name].max);

  return (
    <div key={language} className="w-screen h-screen flex flex-col bg-[var(--surface-0)] text-[var(--text-primary)] overflow-hidden">
      <MidiDrop />
      <LiveSetChooser />
      {/* Top Transport Bar */}
      <TransportBar
        isPlaying={isPlaying}
        samplesLoaded={samplesLoaded}
        evalError={evalError}
        loopLength={compiled.loopLength}
        onPlay={() => void handlePlay()}
        onStop={handleStop}
        isExporting={isExporting}
        onExportWav={handleExportWav}
      />

      {showMiniMeters && <MiniMetersDock />}

      <CommandPalette isPlaying={isPlaying} onPlay={handlePlay} onStop={handleStop} />

      {/* Project-wide panels (arrangement, code) frame the selected track's deck; every divider is draggable. */}
      <div className="flex-1 flex min-h-0 overflow-hidden">
        {showBrowser && (
          <>
            <div className="shrink-0 flex min-h-0" style={{ width: browserWidth }}>
              <SmartBrowserDock />
            </div>
            <Splitter
              orientation="vertical"
              label={tr('Browser width')}
              value={browserWidth}
              min={browserLimits.min}
              max={browserLimits.max}
              defaultValue={BROWSER_WIDTH.default}
              onChange={setBrowserWidth}
            />
          </>
        )}
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          <div className="shrink-0 flex flex-col min-h-0" style={{ height: fit('arrangement') }}>
            <ArrangementTimeline
              isPlaying={isPlaying}
              loopLength={compiled.loopLength}
            />
          </div>
          <Splitter
            orientation="horizontal"
            label={tr('Arrangement height')}
            value={fit('arrangement')}
            min={limits.arrangement.min}
            max={limits.arrangement.max}
            defaultValue={PANEL_DEFAULTS.arrangement}
            onChange={(v) => setSize('arrangement', v)}
          />

          <main className="flex-1 flex min-h-0 overflow-hidden">
            <div className="flex-1 flex flex-col min-w-0 min-h-0">
              {/* Deck Tab Strip */}
              <nav
                aria-label={tr('Workspace Deck')}
                className="h-8 shrink-0 bg-[var(--surface-0)] border-b border-transparent px-3 flex items-stretch gap-1 select-none whitespace-nowrap"
              >
                <div className="flex-1 min-w-0 flex items-stretch gap-1 overflow-x-auto overflow-y-hidden [&>button]:shrink-0">
                <button
                  id="tab-patch"
                  type="button"
                  aria-pressed={bottomTab === 'patch'}
                  onClick={() => setBottomTab('patch')}
                  className={`relative flex items-center gap-1.5 px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    bottomTab === 'patch'
                      ? 'text-zinc-100 bg-white/[0.04]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Workflow className={`w-3.5 h-3.5 ${bottomTab === 'patch' ? 'text-amber-400' : ''}`} />
                  <span>{tr('Patch')}</span>
                  {bottomTab === 'patch' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400" />
                  )}
                </button>
                <button
                  id="tab-clip"
                  type="button"
                  aria-pressed={bottomTab === 'clip'}
                  onClick={() => setBottomTab('clip')}
                  className={`relative flex items-center gap-1.5 px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    bottomTab === 'clip'
                      ? 'text-zinc-100 bg-white/[0.04]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Grid3X3 className={`w-3.5 h-3.5 ${bottomTab === 'clip' ? 'text-amber-400' : ''}`} />
                  <span>{tr('Clip Editor')}</span>
                  {bottomTab === 'clip' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400" />
                  )}
                </button>
                <button
                  id="tab-live"
                  type="button"
                  aria-pressed={bottomTab === 'live'}
                  onClick={() => setBottomTab('live')}
                  className={`relative flex items-center gap-1.5 px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    bottomTab === 'live'
                      ? 'text-zinc-100 bg-white/[0.04]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Radio className={`w-3.5 h-3.5 ${bottomTab === 'live' || liveEnabled ? 'text-rose-400' : ''}`} />
                  <span>{tr('Live')}</span>
                  {isRecording && (
                    <span role="img" aria-label={tr('Recording')} title={tr('Recording')} className="w-2 h-2 rounded-full bg-rose-500 motion-safe:animate-pulse" />
                  )}
                  {bottomTab === 'live' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400" />
                  )}
                </button>
                </div>
                <KeyboardButton />
                <SnapshotSwitch heard={heard} />
                <ViewMenu />
                <button
                  id="command-palette-btn"
                  type="button"
                  onClick={() => window.dispatchEvent(new Event(OPEN_PALETTE_EVENT))}
                  title={tr('Commands and shortcuts (Ctrl/Cmd+K)')}
                  className="flex items-center gap-1.5 px-2 text-[11px] text-zinc-500 hover:text-zinc-200 cursor-pointer"
                >
                  <Command className="w-3.5 h-3.5" />
                  <span className="hidden min-[1800px]:inline">{tr('Commands')}</span>
                </button>
              </nav>
              <KeyboardBar onPlay={() => void handlePlay()} />

              {project.tracks.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-zinc-400">
                  {tr('Add a Synth, Drums or Code track in the arrangement above to start.')}
                </div>
              ) : bottomTab === 'patch' ? (
                <NodePatcher
                  isPlaying={isPlaying}
                  trackWarnings={selectedTrackCompiled?.warnings ?? []}
                />
              ) : bottomTab === 'live' ? (
                <SceneLaunchGrid isPlaying={isPlaying} />
              ) : (
                <ClipEditorDeck
                  isPlaying={isPlaying}
                  loopLength={compiled.loopLength}
                />
              )}
            </div>

            {showMixer && (
              <>
                <Splitter
                  orientation="vertical"
                  label={tr('Mixer width')}
                  invert
                  value={fit('mixer')}
                  min={limits.mixer.min}
                  max={limits.mixer.max}
                  defaultValue={PANEL_DEFAULTS.mixer}
                  onChange={(v) => setSize('mixer', v)}
                />
                <div className="shrink-0 flex min-h-0" style={{ width: fit('mixer') }}>
                  <TrackMixerDock />
                </div>
              </>
            )}
          </main>
        </div>

        {showCodeInspector && (
          <>
            <Splitter
              orientation="vertical"
              label={tr('Code panel width')}
              invert
              value={fit('code')}
              min={limits.code.min}
              max={limits.code.max}
              defaultValue={PANEL_DEFAULTS.code}
              onChange={(v) => setSize('code', v)}
            />
            <div className="shrink-0 flex min-h-0" style={{ width: fit('code') }}>
              <CodeInspectorDrawer
                projectName={project.name}
                cleanCode={compiled.cleanCode}
                clipRanges={compiled.clipRanges}
                selectedClip={compiled.clipRanges.find((r) => r.trackId === selectedTrackId && r.clipId === selectedClipId)}
                runtimeCode={compiled.runtimeCode}
                warnings={compiled.warnings}
                evalError={evalError}
                isPlaying={isPlaying}
              />
            </div>
          </>
        )}
      </div>

      <AutosaveWarning />
      <HintBar />
    </div>
  );
};

export default App;
