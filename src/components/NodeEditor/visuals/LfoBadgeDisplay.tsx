import React from 'react';
import type { ParamMod } from '../../../types/project';
import { tr } from '../../../i18n';

interface Props {
  mod: ParamMod;
  onChange: (mod: ParamMod) => void;
}

/** Says when the LFO is read: once per event (sample & hold), or stepped with `.segment(n)`. */
export const LfoBadgeDisplay: React.FC<Props> = ({ mod, onChange }) => {
  const stepped = (mod.seg ?? 0) > 0;
  return (
    <div className="flex items-center gap-1.5 text-[11px] font-mono">
      <span
        title={tr('Strudel reads the LFO once at the start of each note and holds that value for the note')}
        className="px-1 py-0.5 rounded bg-amber-500/15 text-amber-200 border border-amber-400/30"
      >
        {tr('Per-Event (S&H)')}
      </span>
      <button
        type="button"
        aria-pressed={stepped}
        title={tr('Step the LFO into a fixed number of values per cycle (.segment)')}
        onClick={() => onChange({ ...mod, seg: stepped ? undefined : 4 })}
        className={`nodrag px-1 py-0.5 rounded border cursor-pointer ${
          stepped ? 'bg-amber-500/20 text-amber-200 border-amber-400/40' : 'text-zinc-500 border-transparent hover:text-zinc-200'
        }`}
      >
        {tr('seg')}
      </button>
      {stepped && (
        <input
          aria-label={tr('Steps per cycle')}
          title={tr('Steps per cycle')}
          type="number"
          min={1}
          max={64}
          step={1}
          value={mod.seg}
          onChange={(e) => onChange({ ...mod, seg: Math.max(1, Math.min(64, Math.round(Number(e.target.value)) || 4)) })}
          className="nodrag nowheel w-10 studio-well rounded px-1 py-0.5 text-[11px] text-zinc-200"
        />
      )}
    </div>
  );
};
