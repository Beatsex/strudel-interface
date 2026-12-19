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
      // A random-choice lane ("hh|oh") auditions its first alternative
      token: sound.split('|')[0].trim(),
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
          const chance = lane.chance ? { ...lane.chance } : undefined;
          if (chance) delete chance[absStep];
          return { ...lane, steps: lane.steps.filter((s) => s !== absStep), chance };
        }
        return lane;
      }),
    }));
  };

  /** Right-click an active step to cycle its play chance: 100% → 75% → 50% → 25% (mini-notation `?`). */
  const cycleChance = (laneId: string, localStepIdx: number) => {
    const absStep = barOffset + localStepIdx;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.map((lane) => {
        if (lane.id !== laneId || !lane.steps.includes(absStep)) return lane;
        const current = lane.chance?.[absStep] ?? 1;
        const next = current > 0.8 ? 0.75 : current > 0.6 ? 0.5 : current > 0.3 ? 0.25 : 1;
        const chance = { ...(lane.chance ?? {}) };
        if (next >= 1) delete chance[absStep];
        else chance[absStep] = next;
        return { ...lane, chance };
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
        return { ...lane, steps: Array.from(new Set(mapped)).sort((a, b) => a - b), chance: undefined };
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
      <div className="shrink-0 px-3 py-1.5 bg-[var(--surface-1)] border-b border-transparent flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-[10px] font-semibold text-zinc-400">
            Steps / Bar
          </span>
          <div className="flex items-center studio-well border border-transparent rounded p-0.5">
            {([8, 16] as const).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => handleSetStepsPerBar(n)}
                className={`px-2 py-0.5 rounded text-[10px] font-mono font-semibold cursor-pointer transition-colors ${
                  stepsPerBar === n
                    ? 'bg-white/12 text-amber-300'
                    : 'text-zinc-400 hover:text-zinc-200'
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
            className="studio-btn flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium text-zinc-200 cursor-pointer"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            Add Lane
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="studio-btn px-2 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-rose-200 cursor-pointer"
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
            <div className="w-[148px] shrink-0 text-[10px] text-zinc-500 pl-1">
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
                    className={`text-center font-mono text-[10px] py-0.5 rounded tabular-nums ${
                      isPlayhead
                        ? 'bg-amber-500/25 text-amber-200 font-bold'
                        : isBeatStart
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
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
                <div className="w-[148px] shrink-0 flex items-center gap-1">
                  <button
                    type="button"
                    aria-label={`Audition ${lane.sound}`}
                    onClick={() => auditionSound(lane.sound)}
                    title={`Audition "${lane.sound}"`}
                    className="studio-btn p-1.5 rounded text-zinc-300 hover:text-amber-300 cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3 h-3" />
                  </button>
                  <input
                    type="text"
                    value={lane.sound}
                    aria-label="Drum sound token"
                    onChange={(e) => handleRenameLane(lane.id, e.target.value)}
                    placeholder="bd or hh|oh"
                    title="Use | for a random choice per hit, e.g. hh|oh"
                    className="w-full studio-well border border-white/10 rounded px-2 py-1.5 font-mono text-[11px] text-zinc-100 focus:outline-none focus:border-amber-400/70"
                  />
                  {grid.drumLanes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLane(lane.id)}
                      title="Remove lane"
                      className="p-1 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Tactile Hardware Step Pads */}
                <div
                  className="flex-1 grid gap-1"
                  style={{ gridTemplateColumns: `repeat(${stepsPerBar}, minmax(0, 1fr))` }}
                >
                  {Array.from({ length: stepsPerBar }, (_, stepIdx) => {
                    const isActive = activeSet.has(barOffset + stepIdx);
                    const chance = isActive ? (lane.chance?.[barOffset + stepIdx] ?? 1) : 1;
                    const isPlayhead = activeStep === stepIdx;
                    const beatAlt = Math.floor(stepIdx / beatGroupSize) % 2 === 1;

                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        aria-label={`${lane.sound} step ${stepIdx + 1}${chance < 1 ? ` (${Math.round(chance * 100)}% chance)` : ''}`}
                        aria-pressed={isActive}
                        title={isActive ? `${Math.round(chance * 100)}% chance. Right-click to change.` : undefined}
                        onPointerDown={(e) => {
                          if (e.button !== 0) return;
                          handleCellPointerDown(lane.id, stepIdx, isActive);
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault();
                          if (isActive) cycleChance(lane.id, stepIdx);
                        }}
                        onPointerEnter={() => handleCellPointerEnter(lane.id, stepIdx)}
                        style={{
                          opacity: isActive ? 0.35 + chance * 0.65 : 1,
                          backgroundColor: isActive
                            ? track.color
                            : beatAlt
                              ? 'var(--step-off-alt, hsl(220, 8%, 15.5%))'
                              : 'var(--step-off, hsl(220, 9%, 11.5%))',
                          boxShadow: isActive
                            ? 'inset 0 1px 0 rgba(255,255,255,0.3), inset 0 -1px 2px rgba(0,0,0,0.35)'
                            : 'inset 0 1px 2px rgba(0,0,0,0.45)',
                        }}
                        className={`h-8 rounded-[4px] border transition-colors cursor-pointer ${
                          isActive
                            ? isPlayhead
                              ? 'border-white'
                              : 'border-white/35'
                            : isPlayhead
                              ? 'border-amber-400/80'
                              : 'border-transparent hover:border-white/22'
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
