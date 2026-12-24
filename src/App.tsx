import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Command, Grid3X3, Radio, Workflow } from 'lucide-react';
import { compileLiveRuntime, compileProject } from './compiler/compileProject';
import { ClipEditorDeck } from './components/ClipEditor/ClipEditorDeck';
import { CommandPalette, OPEN_PALETTE_EVENT } from './components/CommandPalette';
import { THEMES, applyTheme, parseTheme, useTheme } from './theme';
import { hintProps, setTooltips, useTooltips } from './tooltips';
import { PANEL_DEFAULTS, Splitter, clamp, usePanelSizes, useViewport } from './components/Splitter';
import { SceneLaunchGrid } from './components/Live/SceneLaunchGrid';
import { CodeInspectorDrawer } from './components/CodeInspector/CodeInspectorDrawer';
import { TrackMixerDock } from './components/Mixer/TrackMixerDock';
import { NodePatcher } from './components/NodeEditor/NodePatcher';
import { ArrangementTimeline } from './components/Timeline/ArrangementTimeline';
import { MiniMetersDock } from './components/Mixer/MiniMetersDock';
import { MidiDrop } from './components/MidiDrop';
import { HintBar } from './components/HintBar';
import { TransportBar } from './components/TransportBar';
import { liveParams } from './engine/liveParams';
import { strudelEngine } from './engine/strudelEngine';
import { useLiveStore } from './store/useLiveStore';
import { useProjectStore } from './store/useProjectStore';
import { SmartBrowserDock } from './components/Browser/SmartBrowserDock';
import { BROWSER_WIDTH, useViewStore } from './store/useViewStore';
import { tr, LANGUAGES, setLanguage, useLanguage } from './i18n';

export const App: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const showCodeInspector = useProjectStore((s) => s.showCodeInspector);
  const showMixer = useProjectStore((s) => s.showMixer);
  const bottomTab = useProjectStore((s) => s.bottomTab);
  const setBottomTab = useProjectStore((s) => s.setBottomTab);
  const structureVersion = useProjectStore((s) => s.structureVersion);

  const [isPlaying, setIsPlaying] = useState(false);
  const [samplesLoaded, setSamplesLoaded] = useState(false);
  const [evalError, setEvalError] = useState<string | null>(null);

  const liveEnabled = useLiveStore((s) => s.enabled);
  const liveSlots = useLiveStore((s) => s.slots);

  const compiled = useMemo(() => compileProject(project), [project]);
  const liveCode = useMemo(
    () => (liveEnabled ? compileLiveRuntime(project, liveSlots) : null),
    [liveEnabled, project, liveSlots],
  );
  const latestRuntimeCodeRef = useRef(compiled.runtimeCode);
  latestRuntimeCodeRef.current = liveCode ?? compiled.runtimeCode;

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

  // Subscribe only to coarse status changes (never 60fps telemetry at top-level App)
  useEffect(() => {
    return strudelEngine.subscribeStatus((st) => {
      setIsPlaying(st.isPlaying);
      setSamplesLoaded(st.samplesLoaded);
      setEvalError(st.evalError);
    });
  }, []);

  // Debounced hot-swap ONLY when structural edits occur while playing
  useEffect(() => {
    if (!isPlaying) return;
    const timer = setTimeout(() => {
      liveParams.syncFromProject(useProjectStore.getState().project);
      void strudelEngine.hotSwap(latestRuntimeCodeRef.current);
    }, 90);
    return () => clearTimeout(timer);
  }, [structureVersion, isPlaying]);

  // Clip launches swap at once (no debounce): the queued bar is only ~0.3 s away
  useEffect(() => {
    if (!isPlaying) return;
    liveParams.syncFromProject(useProjectStore.getState().project);
    void strudelEngine.hotSwap(latestRuntimeCodeRef.current);
  }, [liveEnabled, liveSlots, isPlaying]);

  // Playback restarts at cycle 0, so land pending launches and realign the clips there
  useEffect(() => {
    if (!isPlaying) useLiveStore.getState().settle();
  }, [isPlaying]);

  const handlePlay = useCallback(async () => {
    liveParams.syncFromProject(useProjectStore.getState().project);
    await strudelEngine.play(
      latestRuntimeCodeRef.current,
      project.bpm,
      project.beatsPerCycle,
    );
  }, [project.bpm, project.beatsPerCycle]);

  const handleStop = useCallback(() => {
    strudelEngine.stop();
  }, []);

  const selectedTrackCompiled = compiled.tracks.find((t) => t.trackId === selectedTrackId);

  const [sizes, setSize] = usePanelSizes();
  const theme = useTheme();
  const language = useLanguage();
  const showTips = useTooltips();
  const showMiniMeters = useViewStore((s) => s.showMiniMeters);
  const showBrowser = useViewStore((s) => s.showBrowser);
  const storedBrowserWidth = useViewStore((s) => s.browserWidth);
  const setBrowserWidth = useViewStore((s) => s.setBrowserWidth);
  const viewport = useViewport();
  // Limits keep every panel usable: the deck below the arrangement and the editing area left of the docks never collapse.
  const arrangementLimits = { min: 140, max: viewport.h - 48 - 260 };
  const browserLimits = { min: BROWSER_WIDTH.min, max: Math.min(BROWSER_WIDTH.max, viewport.w - 560 - 200) };
  const browserWidth = showBrowser ? clamp(storedBrowserWidth, browserLimits.min, browserLimits.max) : 0;
  const codeLimits = { min: 260, max: Math.min(720, viewport.w - 560 - browserWidth - (showMixer ? 200 : 0)) };
  const codeWidth = clamp(sizes.code, codeLimits.min, codeLimits.max);
  const mixerLimits = { min: 200, max: Math.min(560, viewport.w - 560 - browserWidth - (showCodeInspector ? codeWidth : 0)) };
  const limits = { arrangement: arrangementLimits, code: codeLimits, mixer: mixerLimits };
  const fit = (name: keyof typeof limits) => clamp(sizes[name], limits[name].min, limits[name].max);

  return (
    <div key={language} className="w-screen h-screen flex flex-col bg-[var(--surface-0)] text-[var(--text-primary)] overflow-hidden">
      <MidiDrop />
      {/* Top Transport Bar */}
      <TransportBar
        isPlaying={isPlaying}
        samplesLoaded={samplesLoaded}
        evalError={evalError}
        loopLength={compiled.loopLength}
        onPlay={() => void handlePlay()}
        onStop={handleStop}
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
                className="h-8 shrink-0 bg-[var(--surface-0)] border-b border-transparent px-3 flex items-stretch gap-1 select-none overflow-hidden whitespace-nowrap [&>button]:shrink-0"
              >
                <button
                  id="tab-patch"
                  type="button"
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
                  onClick={() => setBottomTab('live')}
                  className={`relative flex items-center gap-1.5 px-3 text-[11px] font-semibold transition-colors cursor-pointer ${
                    bottomTab === 'live'
                      ? 'text-zinc-100 bg-white/[0.04]'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  <Radio className={`w-3.5 h-3.5 ${bottomTab === 'live' || liveEnabled ? 'text-rose-400' : ''}`} />
                  <span>{tr('Live')}</span>
                  {bottomTab === 'live' && (
                    <span className="absolute bottom-0 left-0 right-0 h-[2px] bg-amber-400" />
                  )}
                </button>
                <button
                  type="button"
                  aria-pressed={showTips}
                  onClick={() => setTooltips(!showTips)}
                  title={tr('Show plain-language hints when you hover over a control')}
                  className={`ml-auto self-center px-2 py-0.5 rounded text-[11px] cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
                    showTips ? 'text-zinc-300' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {tr('Hover tips')} {showTips ? tr('on') : tr('off')}
                </button>
                <button
                  type="button"
                  aria-pressed={showMiniMeters}
                  onClick={() => useViewStore.getState().toggleMiniMeters()}
                  {...hintProps(tr('MiniMeters: waveform, spectrum and stereo field of the master output'), { shortcut: tr('Alt+M') })}
                  className={`self-center px-2 py-0.5 rounded text-[11px] cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
                    showMiniMeters ? 'text-zinc-300' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {tr('Meters')} {showMiniMeters ? tr('on') : tr('off')}
                </button>
                <button
                  type="button"
                  aria-pressed={showBrowser}
                  onClick={() => useViewStore.getState().toggleBrowser()}
                  {...hintProps(tr('Browser dock: samples, presets and modules'), { shortcut: tr('Alt+B') })}
                  className={`self-center px-2 py-0.5 rounded text-[11px] cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
                    showBrowser ? 'text-zinc-300' : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                >
                  {tr('Browser')}
                </button>
                <select
                  aria-label={tr('Theme')}
                  title={tr('Theme')}
                  value={theme}
                  onChange={(e) => applyTheme(parseTheme(e.target.value))}
                  className="self-center w-[74px] bg-transparent text-[11px] text-zinc-500 hover:text-zinc-200 rounded px-1 py-0.5 cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
                >
                  {THEMES.map((t) => (
                    <option key={t.id} value={t.id} className="bg-[var(--surface-2)] text-zinc-200">{tr(t.label)}</option>
                  ))}
                </select>
                <select
                  id="language-select"
                  aria-label={tr('Language')}
                  title={tr('Language')}
                  value={language}
                  onChange={(e) => void setLanguage(e.target.value)}
                  className="self-center w-[74px] bg-transparent text-[11px] text-zinc-500 hover:text-zinc-200 rounded px-1 py-0.5 cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
                >
                  {LANGUAGES.map((l) => (
                    <option key={l.id} value={l.id} lang={l.id} className="bg-[var(--surface-2)] text-zinc-200">{l.label}</option>
                  ))}
                </select>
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

              {project.tracks.length === 0 ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center text-xs text-zinc-400">
                  {tr('Add a Synth, Drums or Code track on the left to start.')}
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
                runtimeCode={compiled.runtimeCode}
                warnings={compiled.warnings}
                evalError={evalError}
                isPlaying={isPlaying}
                loopLength={compiled.loopLength}
              />
            </div>
          </>
        )}
      </div>

      <HintBar />
    </div>
  );
};

export default App;
