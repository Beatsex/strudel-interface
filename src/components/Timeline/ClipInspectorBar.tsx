import React from 'react';
import { Copy, Trash2, X } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import type { ClipMode, TimelineClip, Track } from '../../types/project';

interface ClipInspectorBarProps {
  track: Track;
  clip: TimelineClip;
}

export const ClipInspectorBar: React.FC<ClipInspectorBarProps> = ({ track, clip }) => {
  const updateClip = useProjectStore((s) => s.updateClip);
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const duplicateClip = useProjectStore((s) => s.duplicateClip);
  const selectClip = useProjectStore((s) => s.selectClip);

  return (
    <div className="bg-[#121722] border-t border-[#222b3a] px-3 py-2 flex flex-wrap items-center gap-3 text-xs">
      <div className="flex items-center gap-2">
        <span
          className="w-2.5 h-2.5 rounded-sm shrink-0"
          style={{ backgroundColor: track.color }}
        />
        <span className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
          Clip
        </span>
        <input
          type="text"
          value={clip.name}
          onChange={(e) => updateClip(track.id, clip.id, { name: e.target.value })}
          className="w-32 bg-[#0c1018] border border-[#263145] rounded px-2 py-0.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
        />
      </div>

      {/* Mode Switcher */}
      <div className="flex items-center bg-[#0c1018] border border-[#263145] rounded p-0.5">
        {(
          [
            ['track', 'Track Patch'],
            ['pattern', 'Pattern Override'],
            ['grid', 'Grid'],
            ['code', 'Raw Strudel Code'],
          ] as Array<[ClipMode, string]>
        ).map(([modeKey, label]) => (
          <button
            key={modeKey}
            type="button"
            onClick={() => updateClip(track.id, clip.id, { mode: modeKey })}
            className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
              clip.mode === modeKey
                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-400/40'
                : 'text-slate-400 hover:text-slate-200 border border-transparent'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Mode-specific inline editor */}
      {clip.mode === 'grid' && (
        <div className="flex items-center gap-2 flex-1">
          <span className="text-[11px] text-emerald-300">
            Visual Grid active ({clip.grid?.stepsPerBar ?? 16} steps/bar)
          </span>
          <button
            type="button"
            onClick={() => useProjectStore.getState().openClipEditor(track.id, clip.id)}
            className="px-2 py-0.5 rounded text-[11px] font-medium bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-400/40 cursor-pointer"
          >
            Open Clip Editor
          </button>
        </div>
      )}
      {clip.mode === 'pattern' && (
        <div className="flex items-center gap-1.5 flex-1 min-w-[220px]">
          <span className="text-[10px] font-mono text-slate-400">mini:</span>
          <input
            type="text"
            value={clip.patternOverride}
            placeholder='e.g. c2 eb2 g2 bb2'
            onChange={(e) => updateClip(track.id, clip.id, { patternOverride: e.target.value })}
            className="flex-1 bg-[#090d14] border border-cyan-500/30 rounded px-2 py-0.5 font-mono text-xs text-cyan-200 focus:outline-none focus:border-cyan-400"
          />
        </div>
      )}

      {clip.mode === 'code' && (
        <div className="flex items-center gap-1.5 flex-1 min-w-[280px]">
          <span className="text-[10px] font-mono text-amber-300">strudel:</span>
          <input
            type="text"
            value={clip.rawCode}
            placeholder='note("c3 e3 g3").s("supersaw").lpf(1200)'
            onChange={(e) => updateClip(track.id, clip.id, { rawCode: e.target.value })}
            className="flex-1 bg-[#090d14] border border-amber-500/40 rounded px-2 py-0.5 font-mono text-xs text-amber-200 focus:outline-none focus:border-amber-400"
          />
        </div>
      )}

      {clip.mode === 'track' && (
        <span className="text-[11px] text-slate-400 flex-1">
          Uses <strong className="text-slate-200">{track.name}</strong>&apos;s node graph below during bars{' '}
          <span className="font-mono text-slate-200">
            {clip.startBar + 1}–{clip.startBar + clip.lengthBars}
          </span>
        </span>
      )}

      {/* Actions */}
      <div className="flex items-center gap-1 ml-auto">
        <button
          type="button"
          onClick={() => duplicateClip(track.id, clip.id)}
          title="Duplicate clip"
          className="p-1 rounded bg-[#182030] hover:bg-[#232e44] text-slate-300 hover:text-white transition-colors cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => deleteClip(track.id, clip.id)}
          title="Delete clip"
          className="p-1 rounded bg-[#182030] hover:bg-rose-500/20 text-slate-300 hover:text-rose-300 transition-colors cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => selectClip(track.id, null)}
          title="Close clip bar"
          className="p-1 rounded hover:bg-[#232e44] text-slate-400 hover:text-slate-200 cursor-pointer"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};
