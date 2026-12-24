import React, { useMemo, useRef, useState } from 'react';
import { Save } from 'lucide-react';
import { tr } from '../i18n';
import { switchVersion } from '../store/history';
import { isVersion, SNAPSHOT_SLOTS, type SnapshotSlot } from '../store/snapshots';
import { useProjectStore } from '../store/useProjectStore';
import { useVariationStore } from '../store/useVariationStore';
import type { ProjectDocument } from '../types/project';
import { useDismiss, useMenu } from './useMenu';

const ITEM = 'studio-btn px-2 py-1 rounded font-medium text-zinc-100 cursor-pointer';

/** Versions A and B of the project: which one `heard` is, and switching between them while the music plays. */
export const SnapshotSwitch: React.FC<{ heard: ProjectDocument }> = ({ heard }) => {
  const snapshots = useProjectStore((s) => s.snapshots);
  const project = useProjectStore((s) => s.project);
  const storeSnapshot = useProjectStore((s) => s.storeSnapshot);
  const [open, setOpen] = useMenu();
  const ref = useDismiss<HTMLDivElement>(open, setOpen);
  /** The version waiting for a yes, because switching to it leaves changes that are in neither. */
  const [wanted, setWanted] = useState<SnapshotSlot | null>(null);
  const slotButtons = useRef<Partial<Record<SnapshotSlot, HTMLButtonElement | null>>>({});

  const isA = useMemo(() => isVersion(heard, snapshots.A), [heard, snapshots.A]);
  const isB = useMemo(() => isVersion(heard, snapshots.B), [heard, snapshots.B]);
  const current = { A: isA, B: isB };
  const changed = Boolean(snapshots.A || snapshots.B) && !isA && !isB;

  // The panel's buttons go away with it, so keyboard focus moves to the version
  const finish = (slot: SnapshotSlot) => {
    setOpen(false);
    slotButtons.current[slot]?.focus();
  };
  /** Storing or leaving a variation that is only tried out keeps it, so nothing heard or edited is out of Undo's reach. */
  const keepVariation = () => {
    if (heard !== project) switchVersion(heard);
    useVariationStore.setState({ preview: null });
  };
  const store = (slot: SnapshotSlot) => {
    keepVariation();
    storeSnapshot(slot, heard);
    finish(slot);
  };
  const switchTo = (slot: SnapshotSlot) => {
    const version = snapshots[slot];
    if (!version) return;
    keepVariation();
    switchVersion(version);
    finish(slot);
  };
  const pick = (slot: SnapshotSlot) => {
    if (!snapshots[slot]) return store(slot);
    if (current[slot]) return;
    if (!changed) return switchTo(slot);
    // Asked in the page: a confirm() would hold up the music
    setWanted(slot);
    setOpen(true);
  };

  return (
    <div ref={ref} role="group" aria-label={tr('Versions A and B')} className="relative flex items-center gap-1 text-[11px]">
      <span role="status" className="text-amber-300">{changed && tr('Changed')}</span>
      {SNAPSHOT_SLOTS.map((slot) => {
        const label = !snapshots[slot]
          ? tr('Store the current version as {0}', slot)
          : current[slot]
            ? tr('This is version {0}', slot)
            : tr('Switch to version {0}', slot);
        return (
          <button
            key={slot}
            ref={(el) => { slotButtons.current[slot] = el; }}
            type="button"
            aria-pressed={current[slot]}
            aria-label={label}
            title={label}
            onClick={() => pick(slot)}
            className={`w-6 h-5 rounded border font-mono font-semibold cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
              current[slot]
                ? 'border-amber-500 bg-amber-500 text-zinc-950'
                : snapshots[slot]
                  ? 'border-white/20 text-zinc-200 hover:bg-white/10'
                  : 'border-dashed border-white/20 text-zinc-500 hover:text-zinc-200'
            }`}
          >
            {slot}
          </button>
        );
      })}
      <button
        type="button"
        aria-expanded={open && !wanted}
        aria-label={tr('Store version')}
        title={tr('Store version')}
        onClick={() => {
          setOpen(!open || wanted !== null);
          setWanted(null);
        }}
        className="p-1 rounded text-zinc-400 hover:text-zinc-100 cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
      >
        <Save className="w-3.5 h-3.5" />
      </button>
      {open && (
        <div
          key={wanted ?? 'store'}
          role={wanted ? 'alertdialog' : undefined}
          aria-label={wanted ? tr('Switch to version {0}', wanted) : undefined}
          className="absolute right-0 top-8 z-50 w-64 rounded-lg studio-module p-3 flex flex-col gap-2 text-xs text-zinc-200 whitespace-normal"
        >
          {wanted ? (
            <>
              <p>{tr('The current version is stored neither as A nor as B. Switching to {0} replaces it; Undo takes you back.', wanted)}</p>
              <div className="flex gap-2">
                <button type="button" autoFocus onClick={() => switchTo(wanted)} className={ITEM}>
                  {tr('Switch to {0}', wanted)}
                </button>
                <button type="button" onClick={() => finish(wanted)} className={ITEM}>
                  {tr('Cancel')}
                </button>
              </div>
            </>
          ) : (
            <>
              {SNAPSHOT_SLOTS.map((slot) => (
                <button key={slot} type="button" disabled={current[slot]} onClick={() => store(slot)} className={`${ITEM} text-left disabled:opacity-40`}>
                  {snapshots[slot] ? tr('Replace {0} with the current version', slot) : tr('Store the current version as {0}', slot)}
                </button>
              ))}
              {(snapshots.A || snapshots.B) && <p className="text-zinc-400">{tr('A replaced version cannot be brought back.')}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
};
