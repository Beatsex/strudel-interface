import React, { useEffect, useRef, useState } from 'react';
import { Piano, Plus, Trash2, Volume2 } from 'lucide-react';
import { clearBar, dropSampleOnLane, firstSound, laneUsesBank, MIN_STEP_VELOCITY, remapLaneSteps, setStep, setStepValue, STEP_EDIT_EVENT, stepRoll, stepVelocity, updateLane } from '../../compiler/lane';
import {
  describeResolution,
  gridResolution,
  resolutionOf,
  stepStart,
  stepWeight,
  type NoteValue,
  type Resolution,
  type StepFeel,
} from '../../compiler/resolution';
import { beatAt, timeSignature } from '../../compiler/timeSignature';
import { strudelEngine } from '../../engine/strudelEngine';
import { nextEditJoins } from '../../store/history';
import { useProjectStore } from '../../store/useProjectStore';
import { LANE_SYNTHS, type ClipGrid, type TimelineClip, type Track } from '../../types/project';
import { useHintStore } from '../../store/useHintStore';
import { hintProps } from '../../tooltips';
import { droppedSample, isSampleDrag } from '../Browser/dnd';
import { StepPicker } from './StepPicker';
import { useContextMenu } from '../ContextMenu';
import { tr } from '../../i18n';

/** 100% → 75% → 50% → 25% → back to 100% (mini-notation `?`). */
const nextChance = (current: number) => (current > 0.8 ? 0.75 : current > 0.6 ? 0.5 : current > 0.3 ? 0.25 : 1);

/** Lane volume knob: drag up/down, arrow keys, double-click resets to full. */
const LaneKnob: React.FC<{ value: number; label: string; onChange: (v: number) => void }> = ({ value, label, onChange }) => {
  const hint = hintProps(tr('{0} lane volume', label), { shortcut: tr('Drag, double-click = reset') });
  const setHintValue = () => useHintStore.getState().setHint({ label: tr('{0} lane volume', label), value: `${Math.round(value * 100)}%`, shortcut: tr('Drag, double-click = reset') });
  const drag = useRef<{ y: number; v: number } | null>(null);
  const [showValue, setShowValue] = useState(false);
  const set = (v: number) => onChange(Math.round(Math.max(0, Math.min(1, v)) * 100) / 100);
  const angle = -135 + value * 270;
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={tr('{0} volume', label)}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(value * 100)}
      aria-valuetext={`${Math.round(value * 100)}%`}
      title={tr('Volume {0}%. Drag up or down, double-click to reset.', Math.round(value * 100))}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, v: value };
        setShowValue(true);
      }}
      onPointerEnter={hint.onPointerEnter}
      onPointerLeave={hint.onPointerLeave}
      onPointerMove={(e) => {
        if (!drag.current) return;
        set(drag.current.v + (drag.current.y - e.clientY) / 120);
        setHintValue();
      }}
      onPointerUp={() => {
        drag.current = null;
        setShowValue(false);
      }}
      onFocus={(e) => e.currentTarget.matches(':focus-visible') && setShowValue(true)}
      onBlur={() => setShowValue(false)}
      onDoubleClick={() => set(1)}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 0.05 : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -0.05 : 0;
        if (d) {
          e.preventDefault();
          set(value + d);
        }
      }}
      className="relative w-6 h-6 shrink-0 rounded-full bg-zinc-300 cursor-ns-resize touch-none focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <span
        className="absolute left-1/2 top-[3px] w-[2px] h-[9px] -ml-px bg-zinc-950 origin-[50%_9px]"
        style={{ transform: `rotate(${angle}deg)` }}
      />
      {showValue && (
        <span className="absolute left-1/2 -top-6 -translate-x-1/2 px-1 rounded bg-[var(--surface-3)] font-mono text-[11px] text-zinc-100 tabular-nums whitespace-nowrap pointer-events-none z-10">
          {Math.round(value * 100)}%
        </span>
      )}
    </div>
  );
};

interface StepSequencerProps {
  track: Track;
  clip: TimelineClip;
  grid: ClipGrid;
  activeBar: number;
  activeStep: number | null;
  onOpenLane: (laneId: string) => void;
}

export const StepSequencer: React.FC<StepSequencerProps> = ({
  track,
  clip,
  grid,
  activeBar,
  activeStep,
  onOpenLane,
}) => {
  const contextMenu = useContextMenu();
  const beats = useProjectStore((s) => timeSignature(s.project).beats);
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const paintModeRef = useRef<'add' | 'remove' | null>(null);
  /** What the pads change: which steps play, how loud each is, or how often it repeats. */
  const [edit, setEdit] = useState<'steps' | 'loudness' | 'rolls'>('steps');
  useEffect(() => {
    const onEdit = (e: Event) => {
      e.preventDefault();
      setEdit((e as CustomEvent<'loudness' | 'rolls'>).detail);
    };
    window.addEventListener(STEP_EDIT_EVENT, onEdit);
    return () => window.removeEventListener(STEP_EDIT_EVENT, onEdit);
  }, []);
  // A stroke over the pads that sets loudness or rolls; all of it is one undo step
  const strokeRef = useRef<{ roll: number; changed: boolean } | null>(null);
  // A sample from the browser dock is over a lane (its id) or over the empty area ('new')
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => {
    const onPointerUp = () => {
      paintModeRef.current = null;
      strokeRef.current = null;
    };
    window.addEventListener('pointerup', onPointerUp);
    return () => window.removeEventListener('pointerup', onPointerUp);
  }, []);

  const res = gridResolution(grid);
  const { stepsPerBar } = res;
  const { value, feel } = describeResolution(res);
  const barOffset = activeBar * stepsPerBar;
  const drumSources = track.nodes.filter((n) => n.type === 'drumPattern' && !n.bypassed);
  const sourceOf = (lane: Pick<ClipGrid['drumLanes'][number], 'source'>) =>
    track.nodes.find((n) => n.id === lane.source) ?? drumSources[0];

  const auditionSound = (lane: Pick<ClipGrid['drumLanes'][number], 'sound' | 'ownSound' | 'source'>) => {
    void strudelEngine.audition({
      kind: 'drums',
      // A random-choice lane ("hh|oh") auditions its first alternative
      token: firstSound(lane.sound),
      bank: laneUsesBank(lane) ? sourceOf(lane)?.params.bank : undefined,
      orbit: track.orbit,
    });
  };

  const setCell = (laneId: string, localStepIdx: number, mode: 'add' | 'remove') => {
    const absStep = barOffset + localStepIdx;
    updateClipGrid(track.id, clip.id, (prev) => updateLane(prev, laneId, (lane) => setStep(lane, absStep, mode === 'add')));
  };

  const setValue = (laneId: string, localStepIdx: number, key: 'velocity' | 'roll', value: number | undefined) => {
    const stroke = strokeRef.current;
    const before = useProjectStore.getState().project;
    nextEditJoins(Boolean(stroke?.changed));
    updateClipGrid(track.id, clip.id, (prev) => updateLane(prev, laneId, (lane) => setStepValue(lane, key, barOffset + localStepIdx, value)));
    nextEditJoins(false);
    if (stroke && useProjectStore.getState().project !== before) stroke.changed = true;
  };

  /** Loudness from where on the pad the pointer is: the top is full. */
  const setLoudness = (e: React.PointerEvent<HTMLElement>, laneId: string, stepIdx: number) => {
    const box = e.currentTarget.getBoundingClientRect();
    const at = (box.bottom - 3 - e.clientY) / (box.height - 6);
    const v = Math.round(Math.max(MIN_STEP_VELOCITY, Math.min(1, at)) * 20) / 20;
    setValue(laneId, stepIdx, 'velocity', v < 1 ? v : undefined);
  };

  /** Alt+click an active step to cycle its play chance: 100% → 75% → 50% → 25% (mini-notation `?`). */
  const cycleChance = (laneId: string, localStepIdx: number) => {
    const absStep = barOffset + localStepIdx;
    updateClipGrid(track.id, clip.id, (prev) =>
      updateLane(prev, laneId, (lane) => {
        if (!lane.steps.includes(absStep)) return lane;
        const next = nextChance(lane.chance?.[absStep] ?? 1);
        const chance = { ...(lane.chance ?? {}) };
        if (next >= 1) delete chance[absStep];
        else chance[absStep] = next;
        return { ...lane, chance };
      }),
    );
  };

  /**
   * Left button paints steps on (or erases when it started on an active step, as before),
   * right button always erases. Alt+click on an active step cycles its play chance.
   */
  const handleCellPointerDown = (e: React.PointerEvent, laneId: string, stepIdx: number, isActive: boolean) => {
    if (e.button === 2) {
      paintModeRef.current = 'remove';
      setCell(laneId, stepIdx, 'remove');
      return;
    }
    if (e.button !== 0) return;
    if (edit !== 'steps') {
      // Touch keeps the pointer on the first pad; let it reach the others
      e.currentTarget.releasePointerCapture?.(e.pointerId);
      const lane = grid.drumLanes.find((l) => l.id === laneId)!;
      const roll = (stepRoll(lane, barOffset + stepIdx) % 4) + 1;
      strokeRef.current = { roll, changed: false };
      if (edit === 'loudness') setLoudness(e as React.PointerEvent<HTMLElement>, laneId, stepIdx);
      else setValue(laneId, stepIdx, 'roll', roll > 1 ? roll : undefined);
      return;
    }
    if (e.altKey) {
      if (isActive) {
        const lane = grid.drumLanes.find((l) => l.id === laneId);
        const next = nextChance(lane?.chance?.[barOffset + stepIdx] ?? 1);
        cycleChance(laneId, stepIdx);
        // The pointer stays on the pad, so refresh the hint bar ourselves
        useHintStore.getState().setHint({
          label: tr('{0}, step {1}', lane?.sound ?? '', stepIdx + 1),
          value: tr('{0}% chance', Math.round(next * 100)),
          shortcut: tr('Drag to paint, right-drag to erase, Alt+click for chance'),
          tone: 'active',
        });
      }
      return;
    }
    const mode = isActive ? 'remove' : 'add';
    paintModeRef.current = mode;
    setCell(laneId, stepIdx, mode);
  };

  const handleCellPointerEnter = (e: React.PointerEvent, laneId: string, stepIdx: number) => {
    // A pointerup outside the window never reaches us: no button down means the stroke is over
    if (e.buttons === 0) {
      paintModeRef.current = null;
      strokeRef.current = null;
    }
    if (strokeRef.current) {
      if (edit === 'loudness') setLoudness(e as React.PointerEvent<HTMLElement>, laneId, stepIdx);
      else setValue(laneId, stepIdx, 'roll', strokeRef.current.roll > 1 ? strokeRef.current.roll : undefined);
    }
    if (!paintModeRef.current) return;
    setCell(laneId, stepIdx, paintModeRef.current);
  };

  const handleRenameLane = (laneId: string, sound: string) => {
    updateClipGrid(track.id, clip.id, (prev) => updateLane(prev, laneId, (l) => ({ ...l, sound, ownSound: undefined })));
  };

  const patchLane = (laneId: string, patch: Partial<ClipGrid['drumLanes'][number]>) => {
    updateClipGrid(track.id, clip.id, (prev) => updateLane(prev, laneId, (l) => ({ ...l, ...patch })));
  };

  const handleAddLane = (sound = 'rim'): string => {
    const id = `lane_${Date.now().toString(36)}`;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: [...prev.drumLanes, { id, sound, steps: [] }],
    }));
    return id;
  };

  /** A lane on a synth oscillator, opened straight in the piano roll where its notes are drawn. */
  const handleAddSynthLane = (waveform: string) => {
    onOpenLane(handleAddLane(waveform));
  };

  /** The pad of the bar a drag is over, or null beside the pads. */
  const padStep = (e: React.DragEvent): number | null => {
    const pad = (e.target as HTMLElement).closest<HTMLElement>('[data-pad]')?.dataset.pad;
    return pad ? Number(pad.split(':')[1]) : null;
  };

  /** Drag handlers for a browser sample: onto a lane replaces its sound (a pad also gets a hit), beside them adds a lane. */
  const dropProps = (lane?: ClipGrid['drumLanes'][number]) => {
    const target = lane?.id ?? 'new';
    const describe = (step: number | null) =>
      useHintStore.getState().setHint({
        label: lane ? tr('Replace {0}', lane.sound) : tr('Add a lane with this sample'),
        value: step !== null ? tr('hit on step {0}', step + 1) : !lane || lane.steps.length === 0 ? tr('hit on step 1') : tr('keeps its hits'),
        tone: 'active',
      });
    return {
      onDragOver: (e: React.DragEvent) => {
        if (!isSampleDrag(e)) return;
        e.preventDefault();
        e.stopPropagation();
        e.dataTransfer.dropEffect = 'copy';
        const step = lane ? padStep(e) : null;
        const next = `${target}:${step ?? ''}`;
        if (next !== dropTarget) describe(step);
        setDropTarget(next);
      },
      onDragLeave: () => setDropTarget((cur) => (cur?.startsWith(`${target}:`) ? null : cur)),
      onDrop: (e: React.DragEvent) => {
        const name = droppedSample(e);
        setDropTarget(null);
        if (!name) return;
        e.preventDefault();
        e.stopPropagation();
        const step = lane ? padStep(e) : null;
        const place = (l: ClipGrid['drumLanes'][number]) =>
          dropSampleOnLane(l, name, step === null ? null : barOffset + step, barOffset);
        updateClipGrid(track.id, clip.id, (prev) =>
          lane
            ? updateLane(prev, lane.id, place)
            : { ...prev, drumLanes: [...prev.drumLanes, place({ id: `lane_${Date.now().toString(36)}`, sound: name, steps: [] })] },
        );
        auditionSound({ sound: name, ownSound: true });
      },
    };
  };

  const handleRemoveLane = (laneId: string) => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.filter((l) => l.id !== laneId),
    }));
  };

  // Trying out step lengths always starts from the hits as last edited, so clicking through them loses nothing
  const editedRef = useRef<{ res: Resolution; lanes: ClipGrid['drumLanes']; shown: ClipGrid['drumLanes'] } | null>(null);
  const setResolution = (value: NoteValue, feel: StepFeel) => {
    const next = resolutionOf(value, feel);
    if (next.stepsPerBar === stepsPerBar && Boolean(next.dotted) === Boolean(res.dotted)) return;
    const hits = (lanes: ClipGrid['drumLanes']) => lanes.reduce((n, l) => n + l.steps.length, 0);
    const from = editedRef.current?.shown === grid.drumLanes ? editedRef.current : { res, lanes: grid.drumLanes };
    const drumLanes = from.lanes.map((lane) => remapLaneSteps(lane, from.res, next));
    editedRef.current = { res: from.res, lanes: from.lanes, shown: drumLanes };
    const merged = hits(from.lanes) - hits(drumLanes);
    updateClipGrid(track.id, clip.id, (prev) => ({ ...prev, stepsPerBar: next.stepsPerBar, dotted: next.dotted, drumLanes }));
    useHintStore.getState().setHint({
      label: tr('Step length {0}', tr(describeResolution(next).label)),
      value: merged > 0 ? merged === 1 ? tr('1 hit merged') : tr('{0} hits merged', merged) : tr('{0} per bar', next.stepsPerBar),
      shortcut: merged > 0 ? tr('Pick a finer step to get them back') : undefined,
      tone: merged > 0 ? 'warn' : 'active',
    });
  };

  const handleClear = () => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      drumLanes: prev.drumLanes.map((l) => clearBar(l, activeBar, stepsPerBar)),
    }));
  };

  // A step opens a group when it starts in a later beat than the step before it
  const beatOf = (step: number) => beatAt(stepStart(res, step), beats);
  const opensBeat = (step: number) => step === 0 || beatOf(step) !== beatOf(step - 1);
  const columns = Array.from({ length: stepsPerBar }, (_, i) => `minmax(0, ${stepWeight(res, i)}fr)`).join(' ');
  const gap = stepsPerBar > 32 ? 'gap-0.5' : 'gap-1';
  const minWidth = Math.max(608, 256 + stepsPerBar * (stepsPerBar > 32 ? 18 : 24));

  /** Arrow keys walk the pads; each lane is one Tab stop. */
  const handlePadKey = (e: React.KeyboardEvent<HTMLButtonElement>, laneIdx: number, stepIdx: number) => {
    const move = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!move) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget
      .closest('[data-step-grid]')
      ?.querySelector<HTMLElement>(`[data-pad="${laneIdx + move[0]}:${stepIdx + move[1]}"]`)
      ?.focus();
  };

  return (
    <div className="flex-1 flex flex-col min-h-[240px] overflow-hidden select-none">
      {/* Toolbar */}
      <div className="shrink-0 px-3 py-1.5 bg-[var(--surface-1)] border-b border-transparent flex flex-wrap items-center justify-between gap-2 text-xs">
        <StepPicker value={value} feel={feel} onPick={setResolution} />

        <div role="group" aria-label={tr('What the pads edit')} className="flex items-center rounded border border-white/12 overflow-hidden">
          {([['steps', tr('Steps')], ['loudness', tr('Loudness')], ['rolls', tr('Rolls')]] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={edit === id}
              onClick={() => setEdit(id)}
              {...hintProps(label, {
                shortcut: id === 'steps' ? tr('Drag to paint, right-drag to erase, Alt+click for chance') : id === 'loudness' ? tr('Drag across the hits; higher on a pad is louder. Keys: + and -') : tr('Click a hit for 2, 3 or 4 repeats; drag to copy it'),
              })}
              className={`px-2 py-1 text-[11px] font-medium cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${edit === id ? 'bg-amber-500/25 text-amber-200' : 'text-zinc-300 hover:text-zinc-100'}`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleAddLane()}
            {...hintProps(tr('Add a drum lane'))}
            className="studio-btn flex items-center gap-1 px-2 py-1 rounded text-[11px] font-medium text-zinc-200 cursor-pointer"
          >
            <Plus className="w-3 h-3 text-amber-400" />
            {tr('Add Lane')}
          </button>
          <select
            aria-label={tr('Add synth lane')}
            value=""
            onChange={(e) => e.target.value && handleAddSynthLane(e.target.value)}
            {...hintProps(tr('Add a synth lane'), { shortcut: tr('Pick a waveform; the lane opens in the piano roll') })}
            className="studio-well border border-white/12 text-[11px] text-zinc-200 rounded px-1.5 py-1 focus:outline-none focus:border-amber-400/70 cursor-pointer"
          >
            <option value="">{tr('+ Synth lane')}</option>
            {LANE_SYNTHS.map((w) => (
              <option key={w} value={w} className="bg-[var(--surface-2)] text-zinc-100">
                {w}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleClear}
            {...hintProps(tr('Clear every step in this bar'), { tone: 'warn' })}
            className="studio-btn px-2 py-1 rounded text-[11px] font-medium text-zinc-300 hover:text-rose-200 cursor-pointer"
          >
            {tr('Clear')}
          </button>
        </div>
      </div>

      {/* Step Grid */}
      <div
        {...dropProps()}
        className={`screen flex-1 overflow-auto p-3 bg-[var(--surface-well)] ${dropTarget === 'new:' ? 'ring-2 ring-inset ring-amber-400/60' : ''}`}
      >
        <div data-step-grid className="flex flex-col gap-1.5" style={{ minWidth }}>
          {/* Step header numbers */}
          <div className="flex items-center gap-2">
            <div className="sticky left-0 z-10 bg-[var(--surface-well)] w-[248px] shrink-0 text-[11px] text-zinc-500 pl-1">
              {tr('Sound')}
            </div>
            <div
              className={`flex-1 grid ${gap}`}
              style={{ gridTemplateColumns: columns }}
            >
              {Array.from({ length: stepsPerBar }, (_, stepIdx) => {
                const isPlayhead = activeStep === stepIdx;
                const isBeatStart = opensBeat(stepIdx);
                return (
                  <div
                    key={stepIdx}
                    className={`${isBeatStart && stepIdx > 0 ? 'ml-1 ' : ''}text-center font-mono text-[11px] py-0.5 rounded tabular-nums ${
                      isPlayhead
                        ? 'bg-amber-500/25 text-amber-200 font-bold'
                        : isBeatStart
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {stepsPerBar <= 32 || isBeatStart ? stepIdx + 1 : ''}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Drum lanes */}
          {grid.drumLanes.map((lane, laneIdx) => {
            const activeSet = new Set(lane.steps);
            return (
              <div
                key={lane.id}
                {...dropProps(lane)}
                className={`flex items-center gap-2 rounded ${lane.muted ? 'opacity-50' : ''} ${dropTarget?.startsWith(`${lane.id}:`) ? 'ring-2 ring-amber-400/70 bg-amber-400/10' : ''}`}
                onContextMenu={(e) =>
                  contextMenu.open(e, [
                    { label: tr('Open in piano roll'), run: () => onOpenLane(lane.id) },
                    { label: lane.muted ? tr('Unmute') : tr('Mute'), run: () => patchLane(lane.id, { muted: !lane.muted }) },
                    ...(drumSources.length > 1
                      ? drumSources.map((n) => ({
                          label: tr('Play through {0}{1}', n.label, sourceOf(lane) === n ? ' ✓' : ''),
                          run: () => patchLane(lane.id, { source: n.id }),
                        }))
                      : []),
                    {
                      label: tr('Remove lane'),
                      danger: true,
                      disabled: grid.drumLanes.length <= 1,
                      run: () => handleRemoveLane(lane.id),
                    },
                  ])
                }
              >
                {/* Audition button + lane sound token & delete */}
                <div className="sticky left-0 z-10 bg-[var(--surface-well)] w-[248px] shrink-0 flex items-center gap-1.5">
                  <button
                    type="button"
                    aria-label={`${lane.muted ? 'Unmute' : 'Mute'} ${lane.sound}`}
                    aria-pressed={!lane.muted}
                    title={lane.muted ? tr('Lane muted. Click to unmute.') : tr('Lane on. Click to mute.')}
                    onClick={() => patchLane(lane.id, { muted: !lane.muted })}
                    {...hintProps(tr('{0} lane', lane.sound), { value: lane.muted ? tr('muted') : tr('on'), shortcut: tr('Click = mute'), tone: lane.muted ? 'warn' : 'active' })}
                    className="w-6 h-6 shrink-0 flex items-center justify-center cursor-pointer"
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${lane.muted ? 'bg-zinc-600/60' : 'bg-emerald-400'}`} />
                  </button>
                  <LaneKnob value={lane.gain ?? 1} label={lane.sound} onChange={(gain) => patchLane(lane.id, { gain })} />
                  <button
                    type="button"
                    aria-label={tr('Audition {0}', lane.sound)}
                    onClick={() => auditionSound(lane)}
                    {...hintProps(tr('Audition {0}', lane.sound))}
                    title={tr('Audition "{0}"', lane.sound)}
                    className="studio-btn p-1.5 rounded text-zinc-300 hover:text-amber-300 cursor-pointer shrink-0"
                  >
                    <Volume2 className="w-3 h-3" />
                  </button>
                  <input
                    type="text"
                    value={lane.sound}
                    aria-label={tr('Drum sound token')}
                    onChange={(e) => handleRenameLane(lane.id, e.target.value)}
                    placeholder={tr('bd or hh|oh')}
                    {...hintProps(tr('Lane sound'), { shortcut: tr('Use | for a random choice, e.g. hh|oh') })}
                    title={tr('{0}{1}. Use | for a random choice per hit, e.g. hh|oh', lane.sound, drumSources.length > 1 ? tr(', through {0}', sourceOf(lane)?.label) : '')}
                    className="w-full studio-well border border-white/10 rounded px-2 py-1.5 font-mono text-[11px] text-zinc-100 focus:outline-none focus:border-amber-400/70"
                  />
                  <button
                    type="button"
                    aria-label={tr('Open {0} in piano roll', lane.sound)}
                    data-lane-piano={lane.id}
                    title={tr('Edit pitch and length in the piano roll')}
                    onClick={() => onOpenLane(lane.id)}
                    {...hintProps(tr('{0}: pitch and length in the piano roll', lane.sound))}
                    className="studio-btn p-1.5 rounded text-zinc-300 hover:text-amber-300 cursor-pointer shrink-0"
                  >
                    <Piano className="w-3 h-3" />
                  </button>
                  {grid.drumLanes.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveLane(lane.id)}
                      title={tr('Remove lane')}
                      {...hintProps(tr('Remove {0} lane', lane.sound), { tone: 'warn' })}
                      className="p-1.5 rounded text-zinc-500 hover:text-rose-400 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>

                {/* Tactile Hardware Step Pads */}
                <div
                  className={`flex-1 grid ${gap}`}
                  style={{ gridTemplateColumns: columns }}
                >
                  {Array.from({ length: stepsPerBar }, (_, stepIdx) => {
                    const isActive = activeSet.has(barOffset + stepIdx);
                    const chance = isActive ? (lane.chance?.[barOffset + stepIdx] ?? 1) : 1;
                    const loud = isActive ? stepVelocity(lane, barOffset + stepIdx) : 1;
                    const roll = isActive ? stepRoll(lane, barOffset + stepIdx) : 1;
                    const isPlayhead = activeStep === stepIdx;
                    const isDropPad = dropTarget === `${lane.id}:${stepIdx}`;
                    const beatAlt = beatOf(stepIdx) % 2 === 1;
                    const groupStart = stepIdx > 0 && opensBeat(stepIdx);
                    const stepHint = hintProps(tr('{0}, step {1}', lane.sound, stepIdx + 1), {
                      value: !isActive ? tr('off') : edit === 'loudness' ? tr('{0}% loud', Math.round(loud * 100)) : edit === 'rolls' ? tr('plays {0}×', roll) : tr('{0}% chance', Math.round(chance * 100)),
                      shortcut: edit === 'steps' ? tr('Drag to paint, right-drag to erase, Alt+click for chance') : undefined,
                      tone: isActive ? 'active' : 'default',
                    });

                    return (
                      <button
                        key={stepIdx}
                        type="button"
                        aria-label={tr('{0} step {1}{2}', lane.sound, stepIdx + 1, `${chance < 1 ? tr(' ({0}% chance)', Math.round(chance * 100)) : ''}${loud < 1 ? `, ${tr('{0}% loud', Math.round(loud * 100))}` : ''}${roll > 1 ? `, ${tr('plays {0}×', roll)}` : ''}`)}
                        aria-pressed={isActive}
                        data-pad={`${laneIdx}:${stepIdx}`}
                        tabIndex={stepIdx === 0 ? 0 : -1}
                        onKeyDown={(e) => {
                          const by = edit === 'loudness' ? (e.key === '+' ? 0.1 : e.key === '-' ? -0.1 : 0) : 0;
                          if (!by) return handlePadKey(e, laneIdx, stepIdx);
                          e.preventDefault();
                          e.stopPropagation();
                          const v = Math.round(Math.max(MIN_STEP_VELOCITY, Math.min(1, loud + by)) * 100) / 100;
                          setValue(lane.id, stepIdx, 'velocity', v < 1 ? v : undefined);
                        }}
                        // Enter and Space only (detail 0); the pointer paints through onPointerDown
                        onClick={(e) => {
                          if (e.detail !== 0) return;
                          if (edit === 'steps') setCell(lane.id, stepIdx, isActive ? 'remove' : 'add');
                          else if (edit === 'rolls') setValue(lane.id, stepIdx, 'roll', roll < 4 ? roll + 1 : undefined);
                        }}
                        onPointerDown={(e) => handleCellPointerDown(e, lane.id, stepIdx, isActive)}
                        onContextMenu={(e) => {
                          // Right button erases; Shift+Right-Click falls through to the lane menu
                          if (e.shiftKey) return;
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onPointerEnter={(e) => {
                          handleCellPointerEnter(e, lane.id, stepIdx);
                          stepHint.onPointerEnter();
                        }}
                        onPointerMove={(e) => edit === 'loudness' && strokeRef.current && e.buttons === 1 && setLoudness(e, lane.id, stepIdx)}
                        onPointerLeave={stepHint.onPointerLeave}
                        style={{
                          opacity: isActive ? 0.35 + chance * 0.65 : 1,
                          backgroundColor: isActive && loud >= 1
                            ? track.color
                            : beatAlt
                              ? 'var(--step-off-alt, hsl(220, 8%, 15.5%))'
                              : 'var(--step-off, hsl(220, 9%, 11.5%))',
                          // A quieter hit fills less of its pad; a roll is cut into its repeats
                          backgroundImage: isActive
                            ? [
                                roll > 1 ? `repeating-linear-gradient(90deg, transparent 0 calc(${100 / roll}% - 2px), rgba(0,0,0,0.6) calc(${100 / roll}% - 2px) ${100 / roll}%)` : '',
                                loud < 1 ? `linear-gradient(to top, ${track.color} ${loud * 100}%, transparent ${loud * 100}%)` : '',
                              ].filter(Boolean).join(', ') || undefined
                            : undefined,
                          boxShadow: isActive
                            ? 'inset 0 1px 0 rgba(255,255,255,0.3), inset 0 -1px 2px rgba(0,0,0,0.35)'
                            : 'inset 0 1px 2px rgba(0,0,0,0.45)',
                        }}
                        className={`${groupStart ? 'ml-1 ' : ''}${edit === 'loudness' ? 'touch-none ' : ''}h-8 rounded-[4px] border cursor-pointer ${isDropPad ? 'ring-2 ring-amber-300 ' : ''}${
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
      {contextMenu.menu}
    </div>
  );
};
