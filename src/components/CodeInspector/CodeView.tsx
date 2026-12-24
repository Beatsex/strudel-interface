import React, { useEffect, useRef } from 'react';
import type { ClipRange } from '../../compiler/compileProject';

interface CodeViewProps {
  code: string;
  /** The selected Clip's part of `code`. */
  mark?: ClipRange;
}

/** Generated code with the selected Clip's part marked and kept in sight. */
export const CodeView: React.FC<CodeViewProps> = ({ code, mark }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const markRef = useRef<HTMLElement | null>(null);

  // On selecting only: an edit moves the code, but must not pull the view back
  useEffect(() => {
    const scroller = scrollerRef.current;
    const box = markRef.current?.getBoundingClientRect();
    if (!scroller || !box) return;
    const view = scroller.getBoundingClientRect();
    if (box.top < view.top || box.bottom > view.bottom) scroller.scrollTop += box.top - view.top - 24;
  }, [mark?.trackId, mark?.clipId]);

  return (
    <div ref={scrollerRef} className="flex-1 overflow-auto p-3 studio-well">
      <pre className="m-0 font-mono text-[11px] leading-relaxed text-zinc-200 whitespace-pre-wrap break-words">
        {code.slice(0, mark?.start)}
        {mark && (
          <>
            <mark
              ref={markRef}
              className="rounded-sm bg-amber-400/12 text-zinc-100 outline outline-1 outline-offset-1 outline-amber-400 [box-decoration-break:clone]"
            >
              {code.slice(mark.start, mark.end)}
            </mark>
            {code.slice(mark.end)}
          </>
        )}
      </pre>
    </div>
  );
};
