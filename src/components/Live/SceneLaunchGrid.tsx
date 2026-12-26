import React, { useEffect, useState } from 'react';
import { Circle, Play, Radio, Square, X } from 'lucide-react';
import { barQuarters } from '../../compiler/timeSignature';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import { clipAtBar, useLiveStore, type LiveLaunch } from '../../store/useLiveStore';
import { replaceWithRecording, toggleRecording, useRecordStore } from '../../store/useRecordStore';
import { tr } from '../../i18n';

/** Next bar line the scheduler has not queued yet, with ~0.3 s headroom for the re-eval. */
function nextLaunchBar(cps: number): number {
  return Math.floor(strudelEngine.scheduledUntil() + 0.3 * cps) + 1;
}

export const SceneLaunchGrid: React.FC<{ isPlaying: boolean }> = ({ isPlaying }) => {
  const project = useProjectStore((s) => s.project);
  const { enabled, slots, setEnabled, launch } = useLiveStore();
  const { status, finished } = useRecordStore();
  const [bar, setBar] = useState(0);

  // Re-render once per bar so queued clips flip to playing when they land
  useEffect(() => {
    if (!isPlaying) {
      setBar(0);
      return;
    }
    return strudelEngine.subscribeTelemetry(() => setBar(Math.floor(strudelEngine.nowCycle())));
  }, [isPlaying]);

  const cps = project.bpm / (60 * barQuarters(project.beatsPerCycle));
  const fire = (changes: LiveLaunch) => {
    if (!enabled) setEnabled(true);
    launch(changes, isPlaying ? nextLaunchBar(cps) : null);
  };

  const columns = project.tracks.map((track) => ({
    track,
    clips: [...track.clips].sort((a, b) => a.startBar - b.startBar),
  }));
  const sceneCount = Math.max(1, ...columns.map((c) => c.clips.length));

  const launchScene = (row: number) => {
    const changes: LiveLaunch = {};
    for (const { track, clips } of columns) {
      // Like a clip launcher: an empty slot in the scene leaves that track playing
      if (clips[row]) changes[track.id] = clips[row].id;
    }
    fire(changes);
  };
  const stopAll = () => fire(Object.fromEntries(project.tracks.map((t) => [t.id, null])));

  const about = enabled
    ? tr('Playback follows the launched clips. Launches land on the next bar.')
    : tr('Playback follows the arrangement. Launch a clip to switch to live mode.');

  return (
    <section aria-label={tr('Live performance')} className="flex-1 min-h-0 flex flex-col studio-chassis select-none">
      <div className="min-h-9 shrink-0 px-3 py-1 border-b border-transparent flex items-center gap-3 [&>button]:whitespace-nowrap">
        <button
          type="button"
          onClick={() => setEnabled(!enabled)}
          aria-pressed={enabled}
          className={`shrink-0 flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer ${
            enabled ? 'bg-rose-500/20 border-rose-400/60 text-rose-200' : 'border-transparent text-zinc-300 hover:text-zinc-100'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          {enabled ? tr('Live mode on') : tr('Live mode off')}
        </button>
        <span title={about} className="min-w-0 line-clamp-2 text-[11px] text-zinc-400">{about}</span>
        <button
          type="button"
          // Turning Live mode on here would silence a playing Arrangement
          disabled={!enabled}
          onClick={() => toggleRecording(isPlaying)}
          aria-pressed={status !== 'off'}
          title={enabled ? tr('Write the Clips you launch and stop into the Arrangement') : tr('Turn Live mode on to record')}
          className={`ml-auto shrink-0 flex items-center gap-1.5 px-2 py-1 rounded text-[11px] font-semibold border cursor-pointer disabled:opacity-40 disabled:cursor-default ${
            status === 'recording' ? 'bg-rose-500 border-rose-400 text-zinc-950' : status === 'armed' ? 'border-rose-400/70 text-rose-300' : 'border-transparent text-zinc-300 hover:text-zinc-100'
          }`}
        >
          <Circle className={`w-3 h-3 fill-current ${status === 'recording' ? 'motion-safe:animate-pulse' : 'text-rose-400'}`} />
          {status === 'recording' ? tr('Stop recording') : status === 'armed' ? tr('Waiting for Play') : tr('Record')}
        </button>
        <button
          type="button"
          onClick={stopAll}
          className="shrink-0 flex items-center gap-1 px-2 py-1 rounded text-[11px] border border-transparent text-zinc-300 hover:text-zinc-100 cursor-pointer"
        >
          <Square className="w-3 h-3" /> {tr('Stop all')}
        </button>
      </div>
      <div role="status">
        {finished && (
          <div className="px-3 py-1.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-200 bg-emerald-500/10">
            <span>
              {finished.leftProject
                ? tr('You left the project while recording. The recording is kept there: Undo takes you back to it.')
                : !finished.bars
                  ? tr('Nothing was recorded: no Clip was playing.')
                  : finished.inPlace
                    ? tr('Recorded to bars {0}–{1}, behind your existing Clips. The loop is set to them.', finished.bars[0] + 1, finished.bars[1])
                    : tr('Recorded to bars {0}–{1}. The loop is set to them.', finished.bars[0] + 1, finished.bars[1])}{' '}
              {finished.bars && enabled && tr('Turn Live mode off to hear it in the Arrangement.')}
            </span>
            {finished.inPlace?.recorded === project && (
              <button
                type="button"
                // The launched Clips may be among the replaced ones, which would cut them off
                disabled={isPlaying}
                title={isPlaying ? tr('Stop playback first') : undefined}
                onClick={replaceWithRecording}
                className="studio-btn px-2 py-0.5 rounded font-medium text-zinc-100 cursor-pointer disabled:opacity-40 disabled:cursor-default"
              >
                {tr('Replace bars {0}–{1} with it', finished.inPlace.bars[0] + 1, finished.inPlace.bars[1])}
              </button>
            )}
            <button
              type="button"
              aria-label={tr('Close')}
              onClick={() => useRecordStore.setState({ finished: null })}
              className="ml-auto p-0.5 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-2">
        <table className="border-separate border-spacing-1">
          <thead>
            <tr>
              <th className="w-20" />
              {columns.map(({ track }) => {
                const playing = clipAtBar(slots[track.id], bar);
                const pendingStop = slots[track.id]?.queued?.clipId === null && bar < (slots[track.id]?.queued?.at ?? 0);
                return (
                  <th key={track.id} className="min-w-28 text-left align-bottom">
                    <div className="flex items-center gap-1.5 px-1 text-[11px] font-semibold text-zinc-200">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ background: track.color }} />
                      <span className="truncate flex-1">{track.name}</span>
                      <button
                        type="button"
                        title={tr('Stop {0} on the next bar', track.name)}
                        aria-label={tr('Stop {0}', track.name)}
                        disabled={!enabled || (playing === null && !pendingStop)}
                        onClick={() => fire({ [track.id]: null })}
                        className={`p-0.5 rounded cursor-pointer disabled:opacity-30 disabled:cursor-default ${
                          pendingStop ? 'text-amber-300 motion-safe:animate-pulse' : 'text-zinc-400 hover:text-zinc-100'
                        }`}
                      >
                        <Square className="w-3 h-3" />
                      </button>
                    </div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: sceneCount }, (_, row) => (
              <tr key={row}>
                <td>
                  <button
                    type="button"
                    onClick={() => launchScene(row)}
                    className="w-full flex items-center gap-1 px-2 py-2 rounded text-[11px] font-semibold border border-transparent text-zinc-200 hover:bg-white/5 cursor-pointer"
                  >
                    <Play className="w-3 h-3" /> {tr('Scene')} {row + 1}
                  </button>
                </td>
                {columns.map(({ track, clips }) => {
                  const clip = clips[row];
                  if (!clip) return <td key={track.id} className="rounded border border-dashed border-transparent" />;
                  const slot = slots[track.id];
                  const isPlayingClip = enabled && clipAtBar(slot, bar) === clip.id;
                  const isQueued = enabled && slot?.queued?.clipId === clip.id && bar < slot.queued.at;
                  return (
                    <td key={track.id}>
                      <button
                        type="button"
                        onClick={() => fire({ [track.id]: clip.id })}
                        aria-pressed={isPlayingClip}
                        title={isQueued ? tr('Starts on the next bar') : tr('Launch {0}', clip.name)}
                        className={`w-full flex items-center gap-1.5 px-2 py-2 rounded text-[11px] text-left border cursor-pointer ${
                          isPlayingClip
                            ? 'bg-emerald-500/20 border-emerald-400/70 text-emerald-100'
                            : isQueued
                              ? 'border-amber-400/70 text-amber-100 motion-safe:animate-pulse'
                              : 'border-transparent text-zinc-300 hover:bg-white/5'
                        }`}
                        style={{ boxShadow: `inset 3px 0 0 ${track.color}` }}
                      >
                        <Play className="w-3 h-3 shrink-0" />
                        <span className="truncate">{clip.name}</span>
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};
