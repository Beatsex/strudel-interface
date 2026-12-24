import React, { useState } from 'react';
import { tr } from '../i18n';
import { saveProjectFile } from '../platform/saveProjectFile';
import { useProjectStore } from '../store/useProjectStore';
import { useViewStore } from '../store/useViewStore';
import { LocalFilesNote } from './LocalFilesNote';

/** Shown from a failed autosave until the next one that works. */
export const AutosaveWarning: React.FC = () => {
  const failed = useViewStore((s) => s.autosaveFailed);
  const [exportFailed, setExportFailed] = useState(false);
  if (!failed) return null;
  const lost =
    failed === 'project'
      ? tr('Autosave failed: this browser cannot store the project. Download it to keep your changes.')
      : tr('Browser storage is full: versions A and B are gone when you close this tab. The current version is saved.');

  const download = () => {
    setExportFailed(false);
    saveProjectFile(useProjectStore.getState().project).catch(() => setExportFailed(true));
  };

  return (
    <div
      role="alert"
      className="shrink-0 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 text-[11px] bg-rose-500/15 border-t border-rose-500/35 text-rose-200"
    >
      <span>{lost}</span>
      {failed === 'project' && (
        <>
          <button type="button" onClick={download} className="studio-btn px-2 py-0.5 rounded font-medium text-zinc-100 cursor-pointer">
            {tr('Download project (JSON)')}
          </button>
          <LocalFilesNote />
        </>
      )}
      {exportFailed && <span>{tr('Could not save project file')}</span>}
    </div>
  );
};
