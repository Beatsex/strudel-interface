import React from 'react';
import { clipFades } from '../../compiler/fades';
import type { TimelineClip } from '../../types/project';

/** The fades drawn over a Clip, as a DAW draws them: the level line, and what it takes away shaded. */
export const FadeShape: React.FC<{ clip: TimelineClip }> = ({ clip }) => {
  const { fadeIn, fadeOut } = clipFades(clip);
  if (!fadeIn && !fadeOut) return null;
  const length = clip.lengthBars;
  return (
    <svg aria-hidden data-testid="clip-fades" className="absolute inset-0 w-full h-full pointer-events-none text-zinc-100" viewBox={`0 0 ${length} 100`} preserveAspectRatio="none">
      {fadeIn > 0 && (
        <>
          <path d={`M0 0H${fadeIn}L0 100Z`} className="fill-black/45" />
          <path d={`M0 100L${fadeIn} 0`} stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" fill="none" />
        </>
      )}
      {fadeOut > 0 && (
        <>
          <path d={`M${length} 0H${length - fadeOut}L${length} 100Z`} className="fill-black/45" />
          <path d={`M${length - fadeOut} 0L${length} 100`} stroke="currentColor" strokeWidth={1.5} vectorEffect="non-scaling-stroke" fill="none" />
        </>
      )}
    </svg>
  );
};
