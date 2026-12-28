import React, { useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { FILTER_RANGE, cleanPoints, isModuleTarget, knobValue, moduleKnob, moduleKnobs, moduleTarget, restValue, valueAt } from '../../compiler/automation';
import { timeSignature } from '../../compiler/timeSignature';
import { formatDb } from '../../engine/units';
import { tr } from '../../i18n';
import { setAutomation, showLane } from '../../store/automation';
import { useProjectStore } from '../../store/useProjectStore';
import { paramLabel } from '../NodeEditor/ParamRows';
import { AUTOMATION_TARGETS, type AutomationPoint, type AutomationTarget, type LaneTarget, type Track } from '../../types/project';

export const LANE_HEIGHT = 64;
const PAD = 6;
const y = (value: number) => PAD + (1 - value) * (LANE_HEIGHT - 2 * PAD);

const NAMES: Record<AutomationTarget, () => string> = {
  volume: () => tr('Volume'),
  pan: () => tr('Pan'),
  lpf: () => tr('Low-pass filter'),
  hpf: () => tr('High-pass filter'),
  room: () => tr('Reverb'),
  delay: () => tr('Delay'),
};

export function formatAutomation(track: Track, target: LaneTarget, value: number): string {
  if (isModuleTarget(target)) {
    const knob = moduleKnob(track, target);
    if (!knob) return '';
    const set = knobValue(knob, value);
    return set >= 100 ? String(Math.round(set)) : String(Math.round(set * 100) / 100);
  }
  if (target === 'volume') return formatDb(value);
  if (target === 'pan') {
    const side = Math.round((value - 0.5) * 200);
    return side ? `${side < 0 ? 'L' : 'R'}${Math.abs(side)}` : 'C';
  }
  if (target === 'lpf' || target === 'hpf') {
    const [min, max] = FILTER_RANGE[target];
    return `${Math.round(min * (max / min) ** value)} Hz`;
  }
  return `${Math.round(value * 100)} %`;
}

/** A lane of a Module that was deleted shows the volume instead. */
export const shownTarget = (track: Track, target: LaneTarget): LaneTarget => (isModuleTarget(target) && !moduleKnob(track, target) ? 'volume' : target);

const help = (target: LaneTarget) =>
  target === 'volume'
    ? tr('Click to add a point, drag to move it, double-click to remove it. The volume follows the line smoothly, below the Track fader.')
    : tr('Click to add a point, drag to move it, double-click to remove it. It changes at each new note, not while a note is held.');

/** The left side of a lane: what it moves, and removing it. */
export const AutomationHeader: React.FC<{ track: Track; target: LaneTarget }> = ({ track, target }) => (
  <div style={{ height: LANE_HEIGHT }} className="px-2.5 flex items-center gap-1 studio-well">
    <select
      value={target}
      onChange={(e) => showLane(track.id, e.target.value as LaneTarget)}
      aria-label={`${tr('Automation')}: ${track.name}`}
      className="flex-1 min-w-0 studio-btn rounded px-1 py-0.5 text-[11px] text-zinc-200 cursor-pointer"
    >
      {AUTOMATION_TARGETS.map((t) => (
        <option key={t} value={t}>
          {NAMES[t]()}
          {track.automation?.[t]?.length ? ' •' : ''}
        </option>
      ))}
      {track.nodes.map((node) => {
        const knobs = moduleKnobs(node);
        return knobs.length ? (
          <optgroup key={node.id} label={node.label}>
            {knobs.map(({ param }) => {
              const t = moduleTarget(node.id, param);
              return (
                <option key={t} value={t}>
                  {node.label}: {paramLabel(param)}
                  {track.automation?.[t]?.length ? ' •' : ''}
                </option>
              );
            })}
          </optgroup>
        ) : null;
      })}
    </select>
    <button
      type="button"
      disabled={!track.automation?.[target]?.length}
      onClick={() => setAutomation(track.id, target, [])}
      title={tr('Remove this automation')}
      aria-label={`${tr('Remove this automation')}: ${track.name}`}
      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 disabled:opacity-30 disabled:pointer-events-none cursor-pointer"
    >
      <Trash2 className="w-3 h-3" />
    </button>
  </div>
);

/** The line itself, over the bars of the Arrangement. */
export const AutomationLane: React.FC<{ track: Track; target: LaneTarget; barWidth: number }> = ({ track, target, barWidth }) => {
  const totalBars = useProjectStore((s) => s.project.totalBars);
  const step = useProjectStore((s) => 1 / timeSignature(s.project).beats);
  const saved = cleanPoints(track.automation?.[target]);
  /** While a point is dragged: the line as it would be, taken over on release as one undo step. */
  const [draft, setDraft] = useState<AutomationPoint[] | null>(null);
  const drag = useRef<number | null>(null);
  const points = draft ?? saved;
  const start = restValue(track, target);
  const width = totalBars * barWidth;

  const at = (e: React.PointerEvent<SVGSVGElement>): AutomationPoint => {
    const box = e.currentTarget.getBoundingClientRect();
    const bar = Math.round((e.clientX - box.left) / barWidth / step) * step;
    const value = 1 - (e.clientY - box.top - PAD) / (LANE_HEIGHT - 2 * PAD);
    return [Math.max(0, Math.min(totalBars, bar)), Math.round(Math.max(0, Math.min(1, value)) * 100) / 100];
  };
  /** A moved point stays between its neighbours. */
  const move = (list: AutomationPoint[], i: number, [bar, value]: AutomationPoint): AutomationPoint[] =>
    list.map((p, j) => (j === i ? [Math.max(list[i - 1]?.[0] ?? 0, Math.min(list[i + 1]?.[0] ?? totalBars, bar)), value] : p));
  const remove = (i: number) => setAutomation(track.id, target, saved.filter((_, j) => j !== i));

  const line = points.length
    ? [[0, points[0][1]], ...points, [totalBars, points[points.length - 1][1]]]
    : [[0, start], [totalBars, start]];

  return (
    <div style={{ height: LANE_HEIGHT }} className="relative studio-well" title={help(target)} onClick={(e) => e.stopPropagation()}>
      <svg
        data-testid={`automation-${target}`}
        width={width}
        height={LANE_HEIGHT}
        className="block touch-none cursor-crosshair"
        style={{ color: track.color }}
        onPointerDown={(e) => {
          if (e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const hit = (e.target as SVGElement).dataset.point;
          if (hit !== undefined) {
            drag.current = Number(hit);
            setDraft(saved);
            return;
          }
          const point = at(e);
          const i = saved.filter((p) => p[0] <= point[0]).length;
          drag.current = i;
          setDraft([...saved.slice(0, i), point, ...saved.slice(i)]);
        }}
        onPointerMove={(e) => {
          if (drag.current === null) return;
          const to = at(e);
          setDraft((list) => list && move(list, drag.current!, to));
        }}
        onPointerUp={() => {
          drag.current = null;
          if (draft && JSON.stringify(draft) !== JSON.stringify(saved)) setAutomation(track.id, target, draft);
          setDraft(null);
        }}
        onPointerCancel={() => {
          drag.current = null;
          setDraft(null);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const hit = (e.target as SVGElement).dataset.point;
          if (hit !== undefined) remove(Number(hit));
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          const hit = (e.target as SVGElement).dataset.point;
          if (hit !== undefined) remove(Number(hit));
        }}
      >
        {Array.from({ length: totalBars }, (_, bar) => (
          <line key={bar} x1={(bar + 1) * barWidth - 0.5} x2={(bar + 1) * barWidth - 0.5} y1={0} y2={LANE_HEIGHT} stroke="currentColor" opacity={0.12} />
        ))}
        <polyline
          points={line.map(([bar, value]) => `${bar * barWidth},${y(value)}`).join(' ')}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeDasharray={points.length ? undefined : '4 4'}
          opacity={points.length ? 1 : 0.6}
        />
        {points.map(([bar, value], i) => (
          <circle
            key={i}
            data-point={i}
            cx={bar * barWidth}
            cy={y(value)}
            r={5}
            fill="currentColor"
            tabIndex={0}
            role="slider"
            aria-label={tr('Point at bar {0}', Math.round((bar + 1) * 100) / 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(value * 100)}
            aria-valuetext={formatAutomation(track, target, value)}
            className="cursor-grab"
            onKeyDown={(e) => {
              const fine = e.shiftKey ? 0.01 : 0.05;
              const by: Record<string, AutomationPoint> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, fine], ArrowDown: [0, -fine] };
              const nudge = by[e.key];
              if (nudge) setAutomation(track.id, target, move(saved, i, [bar + nudge[0], value + nudge[1]]));
              else if (e.key === 'Delete' || e.key === 'Backspace') remove(i);
              else return;
              // The Arrangement's own keys would move or delete the selected Clip as well
              e.preventDefault();
              e.stopPropagation();
            }}
          >
            <title>{`${tr('Bar')} ${Math.round((bar + 1) * 100) / 100}: ${formatAutomation(track, target, value)}`}</title>
          </circle>
        ))}
      </svg>
      {points.length > 0 && (
        <span className={`absolute left-2 text-[10px] font-mono text-zinc-400 pointer-events-none ${valueAt(points, 0) > 0.5 ? 'bottom-0.5' : 'top-0.5'}`}>
          {formatAutomation(track, target, valueAt(points, 0))}
        </span>
      )}
    </div>
  );
};
