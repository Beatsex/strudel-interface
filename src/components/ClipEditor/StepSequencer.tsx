import React, { useEffect, useRef } from 'react';
import { Plus, Trash2, Volume2 } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import type { ClipGrid, TimelineClip, Track } from '../../types/project';

interface StepSequencerProps {
  track: Track;
  clip: TimelineClip;
  grid: ClipGrid;
  activeBar: number;
  activeStep: number | null;
}

export const StepSequencer: React.FC<StepSequencerProps> = ({
  track,
  clip,
  grid,
  activeBar,
  activeStep,
}) => {
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const paintModeRef = useRef<'add' | 'remove' | null>(null);

  useEffect(() => {
    const onPointerUp = () => {
      paintModeRef.current = null;
    };
    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, []);

  const stepsPerBar = grid.stepsPerBar;
  const barOffset = activeBar * stepsPerBar;
  const primaryDrumBank = track.nodes.find((n) => n.type === 'drumPattern')?.params.bank;

  const auditionSound = (sound: string) => {
    void strudelEngine.audition({
      kind: 'drums',
      token: sound,
      bank: primaryDrumBank,
      orbit: track.orbit,
    });
  };

  const setCell = (laneId: string, localStepIdx: number, mode: 'add' | 'remove') => {
    const absStep = barOffset + localStepIdx;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.map((lane) => {
        if (lane.id !== laneId) return lane;
        const has = lane.steps.includes(absStep);
        if (mode === 'add' && !has) {
          return { ...lane, steps: [...lane.steps, absStep].sort((a, b) => a - b) };
        }
        if (mode === 'remove' && has) {
          return { ...lane, steps: lane.steps.filter((s) => s !== absStep) };
        }
        return lane;
      }),
    }));
  };

  const handleCellPointerDown = (laneId: string, stepIdx: number, isActive: boolean) => {
    const mode = isActive ? 'remove' : 'add';
    paintModeRef.current = mode;
    setCell(laneId, stepIdx, mode);
  };

  const handleCellPointerEnter = (laneId: string, stepIdx: number) => {
    if (!paintModeRef.current) return;
    setCell(laneId, stepIdx, paintModeRef.current);
  };

  const handleRenameLane = (laneId: string, sound: string) => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.map((l) => (l.id === laneId ? { ...l, sound } : l)),
    }));
  };

  const handleAddLane = () => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: [
        ...prev.drumLanes,
        { id: `lane_${Date.now().toString(36)}`, sound: 'rim', steps: [] },
      ],
    }));
  };

  const handleRemoveLane = (laneId: string) => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.filter((l) => l.id !== laneId),
    }));
  };

  const handleSetStepsPerBar = (nextSteps: 8 | 16) => {
    if (nextSteps === stepsPerBar) return;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      stepsPerBar: nextSteps,
      drumLanes: prev.drumLanes.map((lane) => {
        const mapped = lane.steps.map((absStep) => {
          const b = Math.floor(absStep / stepsPerBar);
          const local = absStep % stepsPerBar;
          const nextLocal = nextSteps === 8 ? Math.floor(local / 2) : local * 2;
          return b * nextSteps + nextLocal;
        });
        return { ...lane, steps: Array.from(new Set(mapped)).sort((a, b) => a - b) };
      }),
    }));
  };

  const handleClear = () => {
    const barEnd = barOffset + stepsPerBar;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.map((l) => ({
        ...l,
        steps: l.steps.filter((s) => s < barOffset || s >= barEnd),
      })),
    }));
  };

  const beatGroupSize = stepsPerBar === 16 ? 4 : 2;

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden select-none">
      {/* Toolbar */}
      <div className="shrink-0 px-3 py-1.5 bg-[#10141d] border-b border-[#1f2633] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            Steps / Bar
          </span>
          <div className="flex items-center bg-[#090c12] border border-[#232c3d] rounded p-0.5">
            {([8, 16] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSetStepsPerBar(n)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                  stepsPerBar === n
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {n}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddLane}
            className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium bg-[#182030] hover:bg-[#232f46] text-slate-200 border border-[#263248] cursor-pointer"
          >
            <Plus className="w-3 h-3 text-cyan-400" />
            Add Lane
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="px-2 py-1 rounded text-[10px] font-medium bg-[#182030] hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-[#263248] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Step Grid */}
      <div className="flex-1 overflow-auto p-3">
        <div className="min-w-[560px] flex flex-col gap-1.5">
          {/* Step header numbers */}
          <div className="flex items-center gap-2">
            <div className="w-[146px] shrink-0 text-[10px] font-mono uppercase text-slate-500 pl-1">
              Sound
            </div>
            <div
              className="flex-1 grid gap-1"
              style={{ gridTemplateColumns: `repeat(${stepsPerBar}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: stepsPerBar }, (_, stepIdx) => {
                const isPlayhead = activeStep === stepIdx;
                const isBeatStart = stepIdx % beatGroupSize === 0;
                return (
                  <div
                    key={stepIdx}
                    className={`text-center font-mono text-[10px] py-0.5 rounded ${
                      isPlayhead
                        ? 'bg-cyan-400/25 text-cyan-200 font-bold'
                        : isBeatStart
                          ? 'text-slate-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {stepIdx + 1}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drum lanes */}
          {grid.drumLanes.map((lane) => {
            const activeSet = new Set(lane.steps);
            return (
              <div key={lane.id} className="flex items-center gap-2">
                {/* Audition button + lane sound token & delete */}
                <div className="w-[146px] shrink-0 flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Audition ${lane.sound}`}
                    onClick={() => auditionSound(lane.sound)}
                    title={`Audition "${lane.sound}"`}
                    className="p-1.5 rounded bg-[#151c29] hover:bg-cyan-500/20 border border-[#253044] text-slate-300 hover:text-cyan-200 transition-colors cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3 h-3" />
                  </button>
                  <input
                    type="text"
                    value={lane.sound}
                    aria-label="Drum sound token"
                    onChange={(e) => handleRenameLane(lane.id, e.target.value)}
                    placeholder="bd"
                    className="w-full bg-[#131824] border border-[#253044] rounded px-2 py-1.5 font-mono text-[11px] text-cyan-200 focus:outline-none focus:border-cyan-400"
                  />
                  {grid.drumLanes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLane(lane.id)}
                      title="Remove lane"
                      className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Step pads */}
                <div
                  className="flex-1 grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${stepsPerBar}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: stepsPerBar }, (_, stepIdx) => {
                    const isActive = activeSet.has(barOffset + stepIdx);
                    const isPlayhead = activeStep === stepIdx;
                    const beatAlt = Math.floor(stepIdx / beatGroupSize) % 2 === 1;

                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        aria-label={`${lane.sound} step ${stepIdx + 1}`}
                        aria-pressed={isActive}
                        onPointerDown={() => handleCellPointerDown(lane.id, stepIdx, isActive)}
                        onPointerEnter={() => handleCellPointerEnter(lane.id, stepIdx)}
                        style={{
                          backgroundColor: isActive
                            ? track.color
                            : beatAlt
                              ? '#161c29'
                              : '#111622',
                          boxShadow:
                            isActive && isPlayhead
                              ? `0 0 12px ${track.color}`
                              : isPlayhead
                                ? 'inset 0 0 0 1px rgba(34,211,238,0.6)'
                                : undefined,
                        }}
                        className={`h-8 rounded border transition-colors cursor-pointer ${
                          isActive
                            ? 'border-white/50'
                            : isPlayhead
                              ? 'border-cyan-400/70'
                              : 'border-[#232d40] hover:border-[#394865]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
