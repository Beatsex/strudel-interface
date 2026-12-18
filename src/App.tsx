import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Grid3X3, Workflow } from 'lucide-react';
import { compileProject } from './compiler/compileProject';
import { ClipEditorDeck } from './components/ClipEditor/ClipEditorDeck';
import { CodeInspectorDrawer } from './components/CodeInspector/CodeInspectorDrawer';
import { TrackMixerDock } from './components/Mixer/TrackMixerDock';
import { NodePatcher } from './components/NodeEditor/NodePatcher';
import { ArrangementTimeline } from './components/Timeline/ArrangementTimeline';
import { TransportBar } from './components/TransportBar';
import { liveParams } from './engine/liveParams';
import { strudelEngine } from './engine/strudelEngine';
import { useProjectStore } from './store/useProjectStore';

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

  const compiled = useMemo(() => compileProject(project), [project]);
  const latestRuntimeCodeRef = useRef(compiled.runtimeCode);
  latestRuntimeCodeRef.current = compiled.runtimeCode;

  // Keep engine tracked IDs synced for analyser polling
  useEffect(() => {
    strudelEngine.setTrackedIds(project.tracks.map((t) => t.id));
  }, [project.tracks]);

  // Sync live BPM changes immediately without re-eval
  useEffect(() => {
    strudelEngine.setBpm(project.bpm, project.beatsPerCycle);
  }, [project.bpm, project.beatsPerCycle]);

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

  // Spacebar Play/Stop shortcut when not typing in inputs
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      e.preventDefault();
      if (isPlaying) handleStop();
      else void handlePlay();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isPlaying, handlePlay, handleStop]);

  const selectedTrackCompiled = compiled.tracks.find((t) => t.trackId === selectedTrackId);

  return (
    <div className="w-screen h-screen flex flex-col bg-[#0b0d11] text-[#e6e9ef] overflow-hidden">
      {/* Top Transport Bar */}
      <TransportBar
        isPlaying={isPlaying}
        samplesLoaded={samplesLoaded}
        evalError={evalError}
        loopLength={compiled.loopLength}
        onPlay={() => void handlePlay()}
        onStop={handleStop}
      />

      {/* Upper DAW Arrangement Timeline */}
      <ArrangementTimeline
        isPlaying={isPlaying}
        loopLength={compiled.loopLength}
      />

      {/* Lower Split Workspace: Tabbed Patch / Clip Editor Deck + Mixer + Live Strudel Code Inspector */}
      <main className="flex-1 flex min-h-0 overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 min-h-0">
          {/* Deck Tab Strip */}
          <div className="h-8 shrink-0 bg-[#0e121b] border-b border-[#1f2633] px-3 flex items-center gap-1 select-none">
            <button
              type="button"
              onClick={() => setBottomTab('patch')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                bottomTab === 'patch'
                  ? 'bg-[#1a2233] text-cyan-200 border border-cyan-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Workflow className="w-3.5 h-3.5" />
              <span>Patch</span>
            </button>
            <button
              type="button"
              onClick={() => setBottomTab('clip')}
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors cursor-pointer ${
                bottomTab === 'clip'
                  ? 'bg-[#1a2233] text-emerald-200 border border-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5" />
              <span>Clip Editor</span>
            </button>
          </div>

          {bottomTab === 'patch' ? (
            <NodePatcher
              isPlaying={isPlaying}
              trackWarnings={selectedTrackCompiled?.warnings ?? []}
            />
          ) : (
            <ClipEditorDeck
              isPlaying={isPlaying}
              loopLength={compiled.loopLength}
            />
          )}
        </div>

        {showMixer && <TrackMixerDock />}

        {showCodeInspector && (
          <CodeInspectorDrawer
            cleanCode={compiled.cleanCode}
            runtimeCode={compiled.runtimeCode}
            warnings={compiled.warnings}
            evalError={evalError}
          />
        )}
      </main>
    </div>
  );
};

export default App;
