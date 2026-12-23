import React, { useEffect, useState } from 'react';
import { readProjectFile } from '../platform/openProjectFile';
import { useHintStore } from '../store/useHintStore';
import { useProjectStore } from '../store/useProjectStore';

const isMidi = (file: File) => /\.midi?$/i.test(file.name);

/** Drop MIDI files anywhere in the window to add their parts as tracks. */
export const MidiDrop: React.FC = () => {
  const [over, setOver] = useState(false);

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
      const files = [...e.dataTransfer!.files].filter(isMidi);
      if (!files.length) return hint({ label: 'Only MIDI files (.mid) can be dropped here', tone: 'warn' });
      for (const file of files) {
        const result = await readProjectFile(file);
        if ('midi' in result) {
          useProjectStore.getState().importMidi(result.midi);
          hint({ label: `Added ${file.name}`, value: `${result.midi.parts.length} tracks`, shortcut: 'Ctrl+Z removes them', tone: 'active' });
        } else if ('error' in result) hint({ label: `${file.name}: ${result.error}`, tone: 'warn' });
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

  if (!over) return null;
  return (
    <div className="fixed inset-0 z-50 pointer-events-none flex items-center justify-center bg-black/60 border-2 border-amber-400">
      <span className="screen px-4 py-2 rounded bg-[var(--surface-3)] text-sm font-semibold text-zinc-100">Drop a MIDI file to add its tracks</span>
    </div>
  );
};
