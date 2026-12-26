import { importSong } from '../store/localSamples';
import React, { useEffect, useState } from 'react';
import { readLiveFolder, readProjectFile } from '../platform/openProjectFile';
import { foldersFromDrop } from '../platform/readFolder';
import { chooseLiveSet } from './LiveSetChooser';
import { useHintStore } from '../store/useHintStore';
import { useProjectStore } from '../store/useProjectStore';
import { tr, trMessage } from '../i18n';

const isSong = (file: File) => /\.(midi?|als)$/i.test(file.name);

/** Drop MIDI files or Live Sets anywhere in the window to add their parts as tracks; says afterwards what stayed behind. */
export const MidiDrop: React.FC = () => {
  const [over, setOver] = useState(false);
  const notes = useProjectStore((s) => s.importNotes);
  const dismiss = useProjectStore((s) => s.dismissImportNotes);

  useEffect(() => {
    const hasFiles = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
    const onOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      e.dataTransfer!.dropEffect = 'copy';
      setOver(true);
    };
    // relatedTarget is null only when the pointer leaves the window
    const onLeave = (e: DragEvent) => !e.relatedTarget && setOver(false);
    const onDrop = async (e: DragEvent) => {
      if (!hasFiles(e)) return;
      // Whatever the file is: the browser would open it in place of the app
      e.preventDefault();
      setOver(false);
      const hint = useHintStore.getState().setHint;
      // Before any await: the browser drops the folder entries once this handler returns
      const folders = foldersFromDrop(e.dataTransfer!);
      const files = [...e.dataTransfer!.files].filter(isSong);
      if (!files.length && !folders) return hint({ label: tr('Only MIDI files (.mid), Live Sets (.als) and Live project folders can be dropped here'), tone: 'warn' });
      for (const folder of folders ?? []) {
        hint({ label: tr('Reading the project folder…'), tone: 'active' });
        let name = '';
        try {
          const picked = await folder;
          name = picked[0]?.path.split('/')[0] ?? '';
          const result = await readLiveFolder(picked, chooseLiveSet);
          if (!result) {
            useHintStore.getState().clearHint();
            continue;
          }
          if ('midi' in result) {
            void importSong(result.midi);
            hint({ label: tr('Added {0}', result.setPath?.split('/').pop() ?? name), value: tr('{0} tracks', result.midi.parts.length), shortcut: tr('Ctrl+Z removes them'), tone: 'active' });
          } else if ('error' in result) hint({ label: `${name}: ${trMessage(result.error)}`, tone: 'warn' });
          else useHintStore.getState().clearHint();
        } catch {
          // The error can carry the folder's absolute path
          hint({ label: name ? `${name}: ${tr('Could not read the project folder')}` : tr('Could not read the project folder'), tone: 'warn' });
        }
      }
      for (const file of files) {
        const result = await readProjectFile(file);
        if ('midi' in result) {
          void importSong(result.midi);
          hint({ label: tr('Added {0}', file.name), value: tr('{0} tracks', result.midi.parts.length), shortcut: tr('Ctrl+Z removes them'), tone: 'active' });
        } else if ('error' in result) hint({ label: `${file.name}: ${trMessage(result.error)}`, tone: 'warn' });
      }
    };
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop);
    };
  }, []);

  if (!over && notes.length === 0) return null;
  if (!over)
    return (
      <section role="status" aria-label={tr('Imported from the Live Set')} className="fixed right-4 bottom-10 z-50 w-96 max-w-[90vw] studio-module rounded-lg border border-white/15 p-3 flex flex-col gap-2 text-xs text-zinc-200 shadow-xl">
        <h2 className="font-semibold text-zinc-100">{tr('Live Set imported. What did not come along:')}</h2>
        <ul className="list-disc pl-4 flex flex-col gap-1 text-[11px] text-zinc-300 max-h-48 overflow-y-auto">
          {notes.map((n) => (
            <li key={n}>{trMessage(n)}</li>
          ))}
        </ul>
        <button type="button" onClick={dismiss} className="studio-btn self-end px-3 py-1 rounded cursor-pointer">
          {tr('OK')}
        </button>
      </section>
    );
  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/60 border-2 border-amber-400">
      <span className="screen px-4 py-2 rounded bg-[var(--surface-3)] text-sm font-semibold text-zinc-100">{tr('Drop a MIDI file, Live Set or Live project folder to add its tracks')}</span>
    </div>
  );
};
