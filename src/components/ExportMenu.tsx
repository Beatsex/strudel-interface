import React from 'react';
import { ChevronDown } from 'lucide-react';
import { tr, trMessage } from '../i18n';
import { exportMidi, exportStems } from '../store/exportSong';
import { useHintStore } from '../store/useHintStore';
import { useProjectStore } from '../store/useProjectStore';
import type { ProjectDocument } from '../types/project';
import { useDismiss, useMenu } from './useMenu';

/** Runs one of the extra exports on the open Project; a failure goes to `onError`, or else to the hint bar. */
export async function runExport(kind: 'stems' | 'midi', onError?: (message: string) => void, project: ProjectDocument = useProjectStore.getState().project) {
  const hint = useHintStore.getState().setHint;
  try {
    if (kind === 'stems') return await exportStems(project);
    const skipped = await exportMidi(project);
    if (skipped) hint({ label: tr('Export notes as MIDI'), shortcut: tr('{0} hits of samples without a note or drum name are not in the MIDI file', skipped), tone: 'warn' });
  } catch (err) {
    const message = tr('Export failed: {0}', trMessage(err instanceof Error ? err.message : String(err)));
    if (onError) onError(message);
    else hint({ label: tr('Export'), shortcut: message, tone: 'warn' });
  }
}

/** Stems and MIDI, next to the button that exports the mix. */
export const ExportMenu: React.FC<{ project: ProjectDocument; disabled: boolean; onError: (message: string) => void }> = ({ project, disabled, onError }) => {
  const [open, setOpen] = useMenu();
  const ref = useDismiss<HTMLDivElement>(open, setOpen);
  const items = [
    {
      kind: 'stems' as const,
      label: tr('Export each Track as WAV (ZIP)'),
      about: tr('Loop range, mute and solo ignored. The files do not add up exactly to the mix: each passes the limiter on its own, and sidechain ducking and shared effects can differ.'),
    },
    { kind: 'midi' as const, label: tr('Export notes as MIDI'), about: tr('Notes and drum hits of the loop range, with tempo and time signature. Sounds and effects are not included.') },
  ];
  return (
    <div ref={ref} className="relative flex items-center -ml-1">
      <button
        id="export-more-btn"
        type="button"
        aria-expanded={open}
        aria-label={tr('More exports')}
        title={tr('More exports')}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        className="studio-btn px-0.5 py-1.5 rounded text-zinc-300 enabled:hover:text-white enabled:cursor-pointer"
      >
        <ChevronDown className="w-3 h-3" />
      </button>
      {open && (
        <div className="absolute left-0 top-full mt-2 z-50 w-72 rounded-lg studio-module p-1 flex flex-col text-xs">
          {items.map((item) => (
            <button
              key={item.kind}
              type="button"
              onClick={() => {
                setOpen(false);
                void runExport(item.kind, onError, project);
              }}
              className="px-2 py-1.5 rounded text-left text-zinc-200 hover:bg-[var(--surface-3)] cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
            >
              <span className="block font-semibold">{item.label}</span>
              <span className="block text-[11px] text-zinc-400">{item.about}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
