import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import type { PlaceRefusal } from '../../compiler/placeClip';
import { useClipboardStore } from '../../store/clipClipboard';
import { tr } from '../../i18n';

export const CLIP_REFUSALS: Record<PlaceRefusal, string> = {
  range: 'Not enough bars left for this clip',
  taken: 'Another clip is already on these bars',
  noSource: 'This track has no sound source for the clip',
  needsDrums: 'These drum hits need a drum track',
  needsNotes: 'These notes need a synth track',
  patch: 'This clip plays its track\'s patch, which cannot be copied to another track exactly',
};

/** Why a paste or drop did not happen, or that the clip is a Grid clip now. */
export const ClipNoticeBar: React.FC = () => {
  const notice = useClipboardStore((s) => s.notice);

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => useClipboardStore.setState({ notice: null }), 8000);
    return () => clearTimeout(timer);
  }, [notice]);

  if (!notice) return null;
  return (
    <div
      role="status"
      className={`shrink-0 flex items-center gap-3 px-3 py-1 text-[11px] ${
        notice.kind === 'converted' ? 'bg-sky-500/15 text-zinc-200' : 'bg-rose-500/15 text-rose-200'
      }`}
    >
      <span>{notice.kind === 'converted' ? tr('The clip is a Grid clip now, so it keeps its notes on this track.') : tr(CLIP_REFUSALS[notice.kind])}</span>
      <button
        type="button"
        aria-label={tr('Close')}
        onClick={() => useClipboardStore.setState({ notice: null })}
        className="ml-auto text-zinc-400 hover:text-zinc-100 cursor-pointer"
      >
        <X className="w-3 h-3" />
      </button>
    </div>
  );
};
