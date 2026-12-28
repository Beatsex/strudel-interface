import React from 'react';
import { Copy, Link2, Scissors, Trash2, Unlink, X } from 'lucide-react';
import { linkCounts } from '../../compiler/linkedClips';
import { describeResolution, gridResolution } from '../../compiler/resolution';
import { extractClipSourcePattern, gridFromClip } from '../../compiler/seedGrid';
import { useProjectStore } from '../../store/useProjectStore';
import { CLIP_MODE_LABELS, detectTrackGridKind, type ClipMode, type TimelineClip, type Track } from '../../types/project';
import { tr, trNodes } from '../../i18n';
import { FadeField } from './FadeField';

interface ClipInspectorBarProps {
  track: Track;
  clip: TimelineClip;
}

export const ClipInspectorBar: React.FC<ClipInspectorBarProps> = ({ track, clip }) => {
  const updateClip = useProjectStore((s) => s.updateClip);
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const duplicateClip = useProjectStore((s) => s.duplicateClip);
  const makeClipUnique = useProjectStore((s) => s.makeClipUnique);
  const linked = useProjectStore((s) => (linkCounts(s.project).get(clip.linkId ?? '') ?? 0) > 1);
  const splitSelectedClip = useProjectStore((s) => s.splitSelectedClip);
  const selectClip = useProjectStore((s) => s.selectClip);
  const bottomTab = useProjectStore((s) => s.bottomTab);
  const asPatch = { ...clip, mode: 'track' as const };

  return (
    <div className="studio-chassis border-t border-transparent px-3 py-2 flex items-start gap-2 text-xs">
      <div className="flex-1 min-w-0 flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-2">
        <span
          className="w-2.5 h-2.5 rounded-sm shrink-0"
          style={{ backgroundColor: track.color }}
        />
        <span className="text-[11px] text-zinc-400 font-semibold">
          {tr('Clip')}
        </span>
        <input
          type="text"
          value={clip.name}
          onChange={(e) => updateClip(track.id, clip.id, { name: e.target.value })}
          className="w-28 studio-well border border-white/12 rounded px-2 py-0.5 text-xs text-zinc-100 focus:outline-none focus:border-amber-400/70"
        />
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center studio-well border border-transparent rounded p-0.5 gap-0.5">
        {(
          [
            ['track', 'Plays the patterns written in the Patch. Editing them changes every clip in this mode.'],
            ['pattern', 'Plays its own mini-notation through the Patch\'s sound and effects.'],
            ['grid', 'Plays its own steps or notes through the Patch\'s sound and effects. Starts as a copy of what the clip plays now.'],
            ['code', 'Plays its own Strudel code and skips the Patch.'],
            ['audio', 'Plays its sound files through the Patch\'s sound and effects.'],
          ] as Array<[ClipMode, string]>
        ).filter(([modeKey]) => modeKey !== 'audio' || clip.regions).map(([modeKey, about]) => (
          <button
            key={modeKey}
            type="button"
            title={tr(about)}
            aria-pressed={clip.mode === modeKey}
            onClick={() => updateClip(track.id, clip.id, { mode: modeKey })}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              clip.mode === modeKey
                ? 'bg-white/12 text-amber-300 border border-white/18'
                : 'text-zinc-400 hover:text-zinc-100 border border-transparent'
            }`}
          >
            {tr(CLIP_MODE_LABELS[modeKey])}
          </button>
        ))}
      </div>

      <div className="flex items-center gap-2">
        <FadeField key={`in-${clip.id}`} trackId={track.id} clip={clip} side="fadeIn" />
        <FadeField key={`out-${clip.id}`} trackId={track.id} clip={clip} side="fadeOut" />
      </div>

      {/* Mode-specific inline editor */}
      {clip.mode === 'grid' && (
        <div className="flex items-center gap-2 flex-1">
          {clip.grid?.kind === 'drums' && (
            <span className="text-[11px] text-emerald-300 whitespace-nowrap">
              {tr('{0} steps', describeResolution(gridResolution(clip.grid)).label)}
            </span>
          )}
          {bottomTab !== 'clip' && (
            <button
              type="button"
              onClick={() => useProjectStore.getState().openClipEditor(track.id, clip.id)}
              className="studio-btn px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap text-emerald-300 hover:text-emerald-200 cursor-pointer"
            >
              {tr('Open Clip Editor')}
            </button>
          )}
          {extractClipSourcePattern(track, asPatch, detectTrackGridKind(track)) && (
            <button
              type="button"
              title={tr('Replace this clip\'s steps with the patterns in the Patch (undo brings them back)')}
              onClick={() => updateClip(track.id, clip.id, { grid: gridFromClip(track, asPatch).grid })}
              className="studio-btn px-2 py-0.5 rounded text-[11px] font-medium whitespace-nowrap text-zinc-300 hover:text-zinc-100 cursor-pointer"
            >
              {tr('Copy from Patch')}
            </button>
          )}
        </div>
      )}
      {clip.mode === 'pattern' && (
        <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
          <span className="text-[11px] font-mono text-zinc-400">{tr('mini:')}</span>
          <input
            type="text"
            value={clip.patternOverride}
            placeholder={tr('e.g. c2 eb2 g2 bb2')}
            onChange={(e) => updateClip(track.id, clip.id, { patternOverride: e.target.value })}
            className="flex-1 studio-well border border-white/12 rounded px-2 py-0.5 font-mono text-xs text-sky-200 focus:outline-none focus:border-amber-400/70"
          />
        </div>
      )}

      {clip.mode === 'code' && (
        <div className="flex items-center gap-1.5 flex-1 min-w-[280px]">
          <span className="text-[11px] font-mono text-amber-300">{tr('strudel:')}</span>
          <input
            type="text"
            value={clip.rawCode}
            placeholder={tr('note("c3 e3 g3").s("supersaw").lpf(1200)')}
            onChange={(e) => updateClip(track.id, clip.id, { rawCode: e.target.value })}
            className="flex-1 studio-well border border-white/12 rounded px-2 py-0.5 font-mono text-xs text-amber-200 focus:outline-none focus:border-amber-400/70"
          />
        </div>
      )}

      {clip.mode === 'track' && (
        <span className="text-[11px] text-zinc-400 flex-1">
          {trNodes(
            'Uses the Patch of {0} below during bars {1}',
            <strong className="text-zinc-200">{track.name}</strong>,
            <span className="font-mono text-zinc-200 tabular-nums">
              {clip.startBar + 1}–{clip.startBar + clip.lengthBars}
            </span>,
          )}
        </span>
      )}

      </div>

      {/* Actions */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={splitSelectedClip}
          disabled={clip.lengthBars < 2}
          title={tr('Split clip at the playhead, or in the middle (Ctrl+E)')}
          aria-label={tr('Split clip at the playhead, or in the middle (Ctrl+E)')}
          className="studio-btn p-1 rounded text-zinc-300 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-default"
        >
          <Scissors className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => duplicateClip(track.id, clip.id)}
          title={tr('Duplicate clip')}
          className="studio-btn p-1 rounded text-zinc-300 hover:text-white cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => duplicateClip(track.id, clip.id, true)}
          title={tr('Duplicate linked: editing one edits both')}
          aria-label={tr('Duplicate linked: editing one edits both')}
          className="studio-btn p-1 rounded text-zinc-300 hover:text-white cursor-pointer"
        >
          <Link2 className="w-3.5 h-3.5" />
        </button>
        {linked && (
          <button
            type="button"
            onClick={() => makeClipUnique(track.id, clip.id)}
            title={tr('Make unique')}
            aria-label={tr('Make unique')}
            className="studio-btn p-1 rounded text-amber-300 hover:text-white cursor-pointer"
          >
            <Unlink className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => deleteClip(track.id, clip.id)}
          title={tr('Delete clip')}
          className="studio-btn p-1 rounded text-zinc-300 hover:text-rose-300 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => selectClip(track.id, null)}
          title={tr('Close clip bar')}
          className="p-1 rounded hover:bg-white/10 text-zinc-400 hover:text-zinc-100 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
