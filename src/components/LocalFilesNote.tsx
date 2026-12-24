import React from 'react';
import { tr } from '../i18n';
import { useProjectStore } from '../store/useProjectStore';

/** Says what happens to the open project's local audio, wherever it can be shared or downloaded; empty without any. */
export const LocalFilesNote: React.FC<{ className?: string }> = ({ className }) => {
  const hasLocalFiles = useProjectStore((s) => (s.project.customSamples ?? []).some((c) => c?.kind === 'file'));
  if (!hasLocalFiles) return null;
  return (
    <div className={className}>
      {tr('Local audio files are kept in this browser with saved projects. Share links and exported JSON leave the audio out.')}
    </div>
  );
};
