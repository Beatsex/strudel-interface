import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CopyPlus, Dices, FileCode2, Ghost, Grid3X3, Plus } from 'lucide-react';
import { compileGridToMini } from '../../compiler/compileGrid';
import { duplicateLaneBar, isTunedLane } from '../../compiler/lane';
import { gridResolution, stepAt } from '../../compiler/resolution';
import { gridFromClip } from '../../compiler/seedGrid';
import { HUMANIZE_EVENT, humanizeGrid, type Humanize } from '../../compiler/humanize';
import { isRoll, ROLL_EVENT, ROLL_LABELS, ROLLS, rollGrid } from '../../compiler/roll';
import { STRUM_EVENT, strumNotes, type Strum } from '../../compiler/strum';
import { StrumControls } from './StrumControls';
import { VARIATIONS, varyGrid, type Variation } from '../../compiler/variations';
import { HumanizeControls } from './HumanizeControls';
import { strudelEngine } from '../../engine/strudelEngine';
import { makeId, useProjectStore } from '../../store/useProjectStore';
import { useVariationStore } from '../../store/useVariationStore';
import { useViewStore } from '../../store/useViewStore';
import { hintProps } from '../../tooltips';
import { CLIP_MODE_LABELS, createDefaultGrid, detectTrackGridKind, patternBar, type ClipGrid, type GridKind } from '../../types/project';
import { LanePianoRoll } from './LanePianoRoll';
import { ClipPreview, hasPreview } from './ClipPreview';
import { PianoRoll } from './PianoRoll';
import { ghostNotesFor } from './rollMath';
import { StepSequencer } from './StepSequencer';
import { tr, trNodes } from '../../i18n';

interface ClipEditorDeckProps {
  isPlaying: boolean;
  loopLength: number;
}

const VARIATION_LABELS: Record<Variation, string> = {
  busier: 'Busier',
  sparser: 'Sparser',
  'half-time': 'Half-time',
  shifted: 'Shifted',
  reversed: 'Reversed',
};

function barHasContent(grid: ClipGrid, barIndex: number): boolean {
  const stepsPerBar = grid.kind === 'melodic' ? 16 : grid.stepsPerBar;
  const start = barIndex * stepsPerBar;
  const end = start + stepsPerBar;
  if (grid.kind === 'drums') {
    return grid.drumLanes.some((l) => l.steps.some((s) => s >= start && s < end));
  }
  return grid.notes.some((n) => n.step >= start && n.step < end);
}

export const ClipEditorDeck: React.FC<ClipEditorDeckProps> = ({
  isPlaying,
  loopLength,
}) => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectClip = useProjectStore((s) => s.selectClip);
  const addClip = useProjectStore((s) => s.addClip);
  const updateClip = useProjectStore((s) => s.updateClip);
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);

  const showGhostNotes = useViewStore((s) => s.showGhostNotes);
  const toggleGhostNotes = useViewStore((s) => s.toggleGhostNotes);
  const [activeBar, setActiveBar] = useState(0);
  const [openLaneId, setOpenLaneId] = useState<string | null>(null);
  const [playPos, setPlayPos] = useState<{ bar: number | null; step: number | null }>({
    bar: null,
    step: null,
  });

  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];
  const clip = track
    ? track.clips.find((c) => c.id === selectedClipId) ?? track.clips[0] ?? null
    : null;
  const ownGrid = clip?.grid;
  const preview = useVariationStore((s) => s.preview);
  const variation = preview && preview.clipId === clip?.id && preview.base === ownGrid ? preview : null;
  // While a variation is tried out, the editor shows it, read-only
  const grid = variation?.grid ?? ownGrid;
  const barCount = grid?.bars ?? 1;
  const safeActiveBar = Math.min(activeBar, barCount - 1);
  const effectiveStart = project.loopEnabled ? project.loopStart : 0;

  const variationRef = useRef<HTMLSelectElement>(null);
  const humanizeRef = useRef<(() => boolean) | null>(null);
  useEffect(() => {
    const onHumanize = (e: Event) => {
      if (humanizeRef.current?.()) e.preventDefault();
    };
    window.addEventListener(HUMANIZE_EVENT, onHumanize);
    return () => window.removeEventListener(HUMANIZE_EVENT, onHumanize);
  }, []);
  const strumRef = useRef<(() => boolean) | null>(null);
  useEffect(() => {
    const onStrum = (e: Event) => {
      if (strumRef.current?.()) e.preventDefault();
    };
    window.addEventListener(STRUM_EVENT, onStrum);
    return () => window.removeEventListener(STRUM_EVENT, onStrum);
  }, []);
  const rollRef = useRef<((kind: string) => boolean) | null>(null);
  useEffect(() => {
    const onRoll = (e: Event) => {
      if (rollRef.current?.((e as CustomEvent<string>).detail)) e.preventDefault();
    };
    window.addEventListener(ROLL_EVENT, onRoll);
    return () => window.removeEventListener(ROLL_EVENT, onRoll);
  }, []);
  const dropVariation = () => useVariationStore.setState({ preview: null });
  // Leaving the Clip or changing its Grid (also by undo) ends the try-out
  useEffect(() => dropVariation, [clip?.id, ownGrid]);

  // Reset or clamp activeBar when switching clips or reducing grid bar count
  useEffect(() => {
    setActiveBar(0);
    setOpenLaneId(null);
  }, [clip?.id]);

  useEffect(() => {
    if (openLaneId && !grid?.drumLanes.some((l) => l.id === openLaneId)) setOpenLaneId(null);
  }, [openLaneId, grid]);

  useEffect(() => {
    if (activeBar >= barCount) {
      setActiveBar(Math.max(0, barCount - 1));
    }
  }, [activeBar, barCount]);

  // Keep keyboard focus in the deck: the button that opened or closed the lane unmounts, which drops focus to <body>
  const backBtnRef = useRef<HTMLButtonElement>(null);
  const lastLaneIdRef = useRef<string | null>(null);
  useEffect(() => {
    const closedLaneId = lastLaneIdRef.current;
    lastLaneIdRef.current = openLaneId;
    if (openLaneId) {
      backBtnRef.current?.focus();
    } else if (closedLaneId && (!document.activeElement || document.activeElement === document.body)) {
      document.querySelector<HTMLElement>(`[data-lane-piano="${CSS.escape(closedLaneId)}"]`)?.focus();
    }
  }, [openLaneId]);

  const gridMini = useMemo(() => (grid ? compileGridToMini(grid) : ''), [grid]);

  const detectedKind = track ? detectTrackGridKind(track) : 'drums';
  const converted = useMemo(() => (track && clip && clip.mode !== 'grid' ? gridFromClip(track, clip) : null), [track, clip]);
  const source = converted?.source ?? '';
  // What the Clip would look like as a Grid; chord modules, most code etc. give nothing to draw
  const previewGrid = converted && hasPreview(converted.grid) ? converted.grid : null;

  // Only trigger a React update when the active bar or step actually changes
  useEffect(() => {
    if (!isPlaying || !clip || !grid) {
      setPlayPos((prev) => (prev.bar === null && prev.step === null ? prev : { bar: null, step: null }));
      return;
    }
    let lastBar: number | null = null;
    let lastStep: number | null = null;
    return strudelEngine.subscribeTelemetry((frame) => {
      const playheadBar = effectiveStart + (loopLength > 0 ? frame.cycle % loopLength : 0);
      const inClip =
        frame.isPlaying &&
        playheadBar >= clip.startBar &&
        playheadBar < clip.startBar + clip.lengthBars;
      const nextBar = inClip ? Math.floor(patternBar(clip, playheadBar)) % grid.bars : null;
      const nextStep =
        nextBar === safeActiveBar
          ? stepAt(gridResolution(grid), (playheadBar - clip.startBar) % 1)
          : null;
      if (nextBar !== lastBar || nextStep !== lastStep) {
        lastBar = nextBar;
        lastStep = nextStep;
        setPlayPos({ bar: nextBar, step: nextStep });
      }
    });
  }, [isPlaying, clip, grid, effectiveStart, loopLength, safeActiveBar]);

  if (!track) return null;

  if (!clip) {
    return (
      <div className="screen flex-1 flex flex-col items-center justify-center gap-3 p-6 text-center text-zinc-400 bg-[var(--surface-well)]">
        <Grid3X3 className="w-7 h-7 text-zinc-600" />
        <div className="text-xs">
          {trNodes('{0} has no Clips yet.', <strong className="text-zinc-200">{track.name}</strong>)}
        </div>
        <button
          type="button"
          onClick={() => {
            addClip(track.id, project.loopStart, Math.min(4, project.loopEnd - project.loopStart));
          }}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          {tr('Add Clip to {0}', track.name)}
        </button>
      </div>
    );
  }

  const openLane =
    clip.mode === 'grid' && grid?.kind === 'drums' ? grid.drumLanes.find((l) => l.id === openLaneId) : undefined;

  // After the early return, so no hook: this is a cheap scan of a handful of clips
  const ghosts = showGhostNotes && (grid?.kind === 'melodic' || openLane)
    ? ghostNotesFor(project.tracks, track.id, clip, safeActiveBar)
    : undefined;

  const playingGridBar = playPos.bar;
  const activeStep = playPos.step;

  const handleSetGridKind = (nextKind: GridKind) => {
    updateClipGrid(track.id, clip.id, (prev) => ({ ...prev, kind: nextKind }));
    setOpenLaneId(null);
  };

  const handleSetGridBars = (nextBars: 1 | 2 | 4) => {
    updateClipGrid(track.id, clip.id, (prev) => ({ ...prev, bars: nextBars }));
  };

  const handlePickVariation = (kind: string) => {
    const picked = VARIATIONS.find((v) => v === kind);
    if (!picked || !ownGrid) return dropVariation();
    useVariationStore.setState({
      preview: { trackId: track.id, clipId: clip.id, kind: picked, base: ownGrid, grid: varyGrid(ownGrid, picked, makeId) },
    });
  };

  const tryHumanize = (humanize: Humanize) => {
    if (!ownGrid) return;
    useVariationStore.setState({
      preview: { trackId: track.id, clipId: clip.id, kind: 'humanize', humanize, base: ownGrid, grid: humanizeGrid(ownGrid, humanize) },
    });
  };
  const humanizing = variation?.kind === 'humanize' ? variation.humanize : undefined;
  const startHumanize = () => tryHumanize({ vary: 0.15, level: -0.1, seed: Date.now(), noteIds: useVariationStore.getState().noteIds });
  humanizeRef.current = () => {
    if (!ownGrid) return false;
    startHumanize();
    return true;
  };
  const handleRoll = (kind: string) => {
    if (!isRoll(kind) || !ownGrid) return dropVariation();
    useVariationStore.setState({
      preview: { trackId: track.id, clipId: clip.id, kind, base: ownGrid, grid: rollGrid(ownGrid, kind, useVariationStore.getState().scale, makeId) },
    });
  };
  rollRef.current = (kind) => {
    // Only a kind that fits the Grid in the editor
    if (!ownGrid || !(ROLLS[ownGrid.kind] as readonly string[]).includes(kind)) return false;
    handleRoll(kind);
    return true;
  };
  const rolled = variation && isRoll(variation.kind) ? variation.kind : null;

  const tryStrum = (strum: Strum) => {
    if (!ownGrid) return;
    useVariationStore.setState({
      preview: { trackId: track.id, clipId: clip.id, kind: 'strum', strum, base: ownGrid, grid: { ...ownGrid, notes: strumNotes(ownGrid.notes, strum) } },
    });
  };
  const strumming = variation?.kind === 'strum' ? variation.strum : undefined;
  const startStrum = () => tryStrum({ direction: 'up', gap: 0.5, noteIds: useVariationStore.getState().noteIds });
  strumRef.current = () => {
    if (ownGrid?.kind !== 'melodic') return false;
    startStrum();
    return true;
  };

  /** Ends the try-out; the button pressed goes away, so keyboard focus moves to the picker. */
  const handleDecideVariation = (keep: boolean) => {
    if (keep && variation) updateClipGrid(track.id, clip.id, () => variation.grid);
    dropVariation();
    variationRef.current?.focus();
  };

  const handleDuplicateBar = () => {
    if (!grid) return;
    const targetBar = safeActiveBar + 1;
    if (targetBar >= 4) return;
    const nextBars: 1 | 2 | 4 =
      targetBar >= grid.bars ? (targetBar >= 2 ? 4 : 2) : grid.bars;

    updateClipGrid(track.id, clip.id, (prev) => {
      const stepsPerBar = prev.kind === 'melodic' ? 16 : prev.stepsPerBar;
      const srcStart = safeActiveBar * stepsPerBar;
      const srcEnd = srcStart + stepsPerBar;
      const dstStart = targetBar * stepsPerBar;
      const dstEnd = dstStart + stepsPerBar;

      if (prev.kind === 'drums') {
        return {
          ...prev,
          bars: nextBars,
          drumLanes: prev.drumLanes.map((lane) => duplicateLaneBar(lane, safeActiveBar, targetBar, stepsPerBar)),
        };
      }

      const keptNotes = prev.notes.filter((n) => n.step < dstStart || n.step >= dstEnd);
      const copiedNotes = prev.notes
        .filter((n) => n.step >= srcStart && n.step < srcEnd)
        .map((n, idx) => ({
          ...n,
          id: `nt_${Date.now().toString(36)}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          step: n.step - srcStart + dstStart,
        }));
      return {
        ...prev,
        bars: nextBars,
        notes: [...keptNotes, ...copiedNotes],
      };
    });

    setActiveBar(targetBar);
  };

  const handleConvertToGrid = (seedFromCurrent: boolean) => {
    const nextGrid = seedFromCurrent && converted ? converted.grid : createDefaultGrid(detectedKind);
    updateClip(track.id, clip.id, { mode: 'grid', grid: nextGrid });
  };

  const handleEjectToPattern = async () => {
    if (!grid) return;
    // await: the desktop app's confirm() returns a promise
    if (
      grid.kind === 'drums' &&
      grid.drumLanes.some((l) => isTunedLane(l) || l.source) &&
      !(await window.confirm(tr('A pattern plays everything through one source. Pitch, length and separate sources of the lanes are lost. Continue?')))
    )
      return;
    updateClip(track.id, clip.id, {
      mode: 'pattern',
      patternOverride: gridMini,
    });
  };

  const modeLabel = tr(CLIP_MODE_LABELS[clip.mode]);

  return (
    <div
      className="flex-1 flex flex-col min-h-0 overflow-y-auto bg-[var(--surface-well)]"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !openLane || e.defaultPrevented) return;
        if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea')) return;
        setOpenLaneId(null);
      }}
    >
      {/* Clip selector + multi-bar controls inside Clip Editor */}
      <div className="shrink-0 px-3 py-1.5 studio-chassis border-b border-transparent flex flex-wrap items-center justify-between gap-2 text-xs select-none">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: track.color }}
          />
          <span className="font-semibold text-zinc-100 truncate">
            {track.name}
          </span>
          <span className="text-zinc-500">/</span>
          <select
            aria-label={tr('Select Clip to edit')}
            value={clip.id}
            onChange={(e) => selectClip(track.id, e.target.value)}
            className="studio-well border border-white/12 rounded px-2 py-0.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400/70 cursor-pointer"
          >
            {track.clips.map((c) => (
              <option key={c.id} value={c.id} className="bg-[var(--surface-2)]">
                {tr('{0} (Bars {1}–{2})', c.name, c.startBar + 1, c.startBar + c.lengthBars)}
              </option>
            ))}
          </select>
          {openLane && (
            <>
              <span className="text-zinc-500">/</span>
              <button
                type="button"
                ref={backBtnRef}
                aria-label={tr('Back to step sequencer from {0} (Esc)', openLane.sound)}
                title={tr('Back to step sequencer (Esc)')}
                onClick={() => setOpenLaneId(null)}
                className="studio-btn px-2 py-0.5 rounded font-mono text-[11px] text-amber-300 hover:text-amber-200 cursor-pointer"
              >
                {openLane.sound}
              </button>
            </>
          )}

          {/* Multi-bar Grid length & page switcher */}
          {clip.mode === 'grid' && grid && (
            <>
              <div className="h-4 w-px bg-white/10" />
              <div inert={Boolean(variation)} className="flex items-center gap-1 inert:opacity-40">
                <span className="text-[11px] font-semibold text-zinc-500">
                  {tr('Bars')}
                </span>
                <div className="flex items-center studio-well border border-transparent rounded p-0.5">
                  {([1, 2, 4] as const).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => handleSetGridBars(b)}
                      className={`px-1.5 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer ${
                        grid.bars === b
                          ? 'bg-white/12 text-amber-300'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      {b}B
                    </button>
                  ))}
                </div>
              </div>

              {grid.bars > 1 && (
                <div className="flex items-center studio-well border border-transparent rounded p-0.5 gap-0.5">
                  {Array.from({ length: grid.bars }, (_, barIdx) => {
                    const isViewing = safeActiveBar === barIdx;
                    const isPlayingBar = playingGridBar === barIdx;
                    const hasData = barHasContent(grid, barIdx);
                    return (
                      <button
                        key={barIdx}
                        type="button"
                        onClick={() => setActiveBar(barIdx)}
                        className={`flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono font-semibold cursor-pointer transition-colors ${
                          isViewing
                            ? 'bg-white/14 text-white border border-white/20'
                            : isPlayingBar
                              ? 'bg-amber-500/15 text-amber-200 border border-amber-400/30'
                              : 'text-zinc-400 hover:text-zinc-200 border border-transparent'
                        }`}
                      >
                        <span>{tr('Bar')} {barIdx + 1}</span>
                        {isPlayingBar ? (
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                        ) : hasData ? (
                          <span
                            className="w-1.5 h-1.5 rounded-full opacity-75"
                            style={{ backgroundColor: track.color }}
                          />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}

              <select
                id="variation-select"
                ref={variationRef}
                aria-label={tr('Variation')}
                title={tr('Try a variation of this Grid; it only stays when you keep it')}
                value={variation && !humanizing && !strumming && !rolled ? variation.kind : ''}
                onChange={(e) => handlePickVariation(e.target.value)}
                className={`studio-well border rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer focus:outline-none focus:border-amber-400/70 ${
                  variation ? 'border-amber-400/70 text-amber-300' : 'border-white/12 text-zinc-200'
                }`}
              >
                <option value="" className="bg-[var(--surface-2)] text-zinc-200">{variation ? tr('Original') : tr('Variation')}</option>
                {VARIATIONS.map((v) => (
                  <option key={v} value={v} className="bg-[var(--surface-2)] text-zinc-200">{tr(VARIATION_LABELS[v])}</option>
                ))}
              </select>
              <select
                id="roll-select"
                aria-label={tr('Roll the dice')}
                title={ownGrid?.kind === 'drums' ? tr('Roll a new drum beat; it only stays when you keep it') : tr('Roll new notes in the scale picked next to Scale, or C minor; they only stay when you keep them')}
                value={rolled ?? ''}
                onChange={(e) => handleRoll(e.target.value)}
                className={`studio-well border rounded px-1.5 py-0.5 text-[11px] font-medium cursor-pointer focus:outline-none focus:border-amber-400/70 ${
                  rolled ? 'border-amber-400/70 text-amber-300' : 'border-white/12 text-zinc-200'
                }`}
              >
                <option value="" className="bg-[var(--surface-2)] text-zinc-200">{rolled ? tr('Original') : tr('Roll the dice')}</option>
                {(ownGrid ? ROLLS[ownGrid.kind] : []).map((r) => (
                  <option key={r} value={r} className="bg-[var(--surface-2)] text-zinc-200">{tr(ROLL_LABELS[r])}</option>
                ))}
              </select>
              {rolled && (
                <button type="button" onClick={() => handleRoll(rolled)} title={tr('Roll again')} aria-label={tr('Roll again')} className="studio-btn px-1.5 py-1 rounded text-zinc-200 cursor-pointer">
                  <Dices className="w-3.5 h-3.5 text-amber-400" />
                </button>
              )}
              <button
                type="button"
                aria-pressed={Boolean(humanizing)}
                onClick={() => (humanizing ? dropVariation() : startHumanize())}
                title={tr('Vary how loud the notes or hits are; it only stays when you keep it')}
                className={`studio-btn px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${humanizing ? 'text-amber-300' : 'text-zinc-200'}`}
              >
                {tr('Humanize')}
              </button>
              {ownGrid?.kind === 'melodic' && (
                <button
                  type="button"
                  aria-pressed={Boolean(strumming)}
                  onClick={() => (strumming ? dropVariation() : startStrum())}
                  title={tr('Let the notes of a chord start one after the other; it only stays when you keep it')}
                  className={`studio-btn px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${strumming ? 'text-amber-300' : 'text-zinc-200'}`}
                >
                  {tr('Strum')}
                </button>
              )}
              {variation ? (
                <span className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleDecideVariation(true)}
                    className="px-2 py-0.5 rounded text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
                  >
                    {tr('Keep')}
                  </button>
                  <button type="button" onClick={() => handleDecideVariation(false)} className="studio-btn px-2 py-0.5 rounded text-[11px] font-medium text-zinc-200 cursor-pointer">
                    {tr('Cancel')}
                  </button>
                </span>
              ) : (
                <button
                  type="button"
                  disabled={safeActiveBar >= 3}
                  onClick={handleDuplicateBar}
                  title={tr('Copy current bar into next bar (expands Grid up to 4 bars)')}
                  className="studio-btn flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-zinc-200 disabled:opacity-40 cursor-pointer"
                >
                  <CopyPlus className="w-3 h-3 text-amber-400" />
                  <span>{tr('Duplicate Bar')}</span>
                </button>
              )}
            </>
          )}
        </div>

        {strumming && <StrumControls value={strumming} onChange={tryStrum} />}

        {humanizing && <HumanizeControls value={humanizing} lanes={ownGrid?.kind === 'drums' ? ownGrid.drumLanes : undefined} onChange={tryHumanize} />}

        {clip.mode === 'grid' && grid ? (
          <div inert={Boolean(variation)} className="flex items-center gap-2 inert:opacity-40">
            {(grid.kind === 'melodic' || openLane) && (
              <button
                type="button"
                aria-pressed={showGhostNotes}
                onClick={toggleGhostNotes}
                {...hintProps(tr('Ghost notes: the other tracks behind this clip'), { value: showGhostNotes ? tr('on') : tr('off'), shortcut: tr('Alt+V') })}
                className={`studio-btn flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium cursor-pointer ${showGhostNotes ? 'text-amber-300' : 'text-zinc-400 hover:text-zinc-200'}`}
              >
                <Ghost className="w-3 h-3" />
                <span>{tr('Ghost')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleEjectToPattern}
              title={tr('One-way convert this Grid into editable Strudel mini-notation (ADR-0001)')}
              className="studio-btn flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
            >
              <FileCode2 className="w-3 h-3" />
              <span>{tr('Eject to Pattern')}</span>
            </button>
            <div className="flex items-center studio-well border border-transparent rounded p-0.5">
              {(
                [
                  ['drums', 'Step Sequencer'],
                  ['melodic', 'Piano Roll'],
                ] as Array<[GridKind, string]>
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => handleSetGridKind(k)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer transition-colors ${
                    grid.kind === k
                      ? 'bg-white/12 text-emerald-300'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  {tr(label)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <span className="text-[11px] text-zinc-500">
            {tr('Mode:')} {modeLabel}
          </span>
        )}
      </div>

      {/* Body */}
      {clip.mode === 'audio' ? (
        <div className="screen flex-1 overflow-auto p-4">
          <table className="text-[11px] text-zinc-300 text-left [&_th]:pr-6 [&_th]:font-medium [&_th]:text-zinc-500 [&_td]:pr-6">
            <thead>
              <tr>
                <th>{tr('Sample')}</th>
                <th>{tr('Bar')}</th>
                <th>{tr('Semitones')}</th>
                <th>{tr('Level')}</th>
              </tr>
            </thead>
            <tbody>
              {/* A split Clip lists what has started by its end, also from before it */}
              {(clip.regions ?? []).filter((r) => !clip.cut || r.at < patternBar(clip, clip.startBar) + clip.lengthBars).map((r, i) => (
                <tr key={i}>
                  <td className="font-mono">{r.sample}</td>
                  <td>{(Math.max(clip.cut ? clip.startBar : 0, clip.startBar + r.at - patternBar(clip, clip.startBar)) + 1).toFixed(2)}</td>
                  <td>{r.pitch ?? 0}</td>
                  <td>{Math.round((r.gain ?? 1) * 100)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : clip.mode !== 'grid' || !grid ? (
        <div className="screen flex-1 shrink-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
          {previewGrid && <ClipPreview grid={previewGrid} color={track.color} />}
          <div className="text-xs text-zinc-300 max-w-lg">
            {previewGrid
              ? tr('You can listen to this clip. To change it, make it editable.')
              : tr('This clip can\'t be shown as a grid. An empty grid replaces what it plays; Undo brings it back.')}
          </div>
          <div className="flex items-center gap-2">
            {previewGrid && (
              <button
                id="convert-to-grid-btn"
                type="button"
                onClick={() => handleConvertToGrid(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
              >
                <Grid3X3 className="w-3.5 h-3.5" />
                {tr('Make editable')}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleConvertToGrid(false)}
              className="studio-btn px-3 py-1.5 rounded text-xs font-medium text-zinc-200 cursor-pointer"
            >
              {tr('Start Empty Grid')}
            </button>
          </div>
          {previewGrid && (clip.mode === 'code' || !converted?.lossless) && (
            <div className="text-[11px] text-zinc-400 max-w-lg">
              {clip.mode === 'code'
                ? tr('Only the first pattern in the code is taken over; the rest stops playing. Undo brings it back.')
                : tr('Uneven rhythms are rounded and some sounds may be left out. Undo brings them back.')}
            </div>
          )}
          {source && (
            <details key={clip.id} className="max-w-lg text-[11px] text-zinc-400">
              <summary className="cursor-pointer hover:text-zinc-200">{tr('Show code')}</summary>
              <div className="mt-1 px-3 py-1.5 rounded studio-well border border-white/10 font-mono text-amber-200/90 break-all">
                {`"${source}"`}
              </div>
            </details>
          )}
          <div className="text-[11px] text-zinc-400">{tr('Variations (busier, sparser, half-time…) need a Grid first.')}</div>
        </div>
      ) : (
      <div inert={Boolean(variation)} className="contents">
      {grid.kind === 'melodic' ? (
        <PianoRoll
          key={clip.id}
          track={track}
          ghosts={ghosts}
          notes={grid.notes}
          onChangeNotes={(fn) => updateClipGrid(track.id, clip.id, (g) => ({ ...g, notes: fn(g.notes) }))}
          preview={gridMini}
          activeBar={safeActiveBar}
          bars={grid.bars}
          activeStep={activeStep}
        />
      ) : openLane ? (
        <LanePianoRoll
          key={`${clip.id}:${openLane.id}`}
          track={track}
          ghosts={ghosts}
          clipId={clip.id}
          lane={openLane}
          resolution={gridResolution(grid)}
          bars={grid.bars}
          activeBar={safeActiveBar}
          activeStep={activeStep}
        />
      ) : (
        <StepSequencer
          track={track}
          clip={clip}
          grid={grid}
          activeBar={safeActiveBar}
          activeStep={activeStep}
          onOpenLane={setOpenLaneId}
        />
      )}
      </div>
      )}
    </div>
  );
};
