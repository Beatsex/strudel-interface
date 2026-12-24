import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMenu } from '../useMenu';
import { Boxes, ChevronDown, Library, Plus, Save, Trash2 } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import {
  FACTORY_CHAINS,
  chainPresetFrom,
  loadUserPresets,
  modulePresetFrom,
  saveUserPresets,
  type ChainPreset,
  type UserPreset,
} from '../../store/userPresets';
import type { PatchNode, Track } from '../../types/project';
import { tr } from '../../i18n';

interface PresetBrowserProps {
  track: Track;
  /** The module selected on the canvas, if any: the one "Save module" stores. */
  selectedNode: PatchNode | null;
}

const rowClass =
  'group w-full flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white transition-colors';

export const PresetBrowser: React.FC<PresetBrowserProps> = ({ track, selectedNode }) => {
  const addNode = useProjectStore((s) => s.addNode);
  const addTrackFromChain = useProjectStore((s) => s.addTrackFromChain);

  const [open, setOpen] = useMenu();
  const [presets, setPresets] = useState<UserPreset[]>(loadUserPresets);
  const [name, setName] = useState('');
  const [filter, setFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as globalThis.Node)) setOpen(false);
    };
    window.addEventListener('mousedown', close);
    return () => window.removeEventListener('mousedown', close);
  }, [open]);

  const commit = (next: UserPreset[]) => {
    if (!saveUserPresets(next)) {
      setError(tr('Could not save: browser storage is full or blocked.'));
      return;
    }
    setError(null);
    setPresets(next);
  };

  const savableNode = selectedNode && selectedNode.type !== 'trackOut' ? selectedNode : null;
  const saveModule = () => {
    if (!savableNode) return;
    commit([...presets, modulePresetFrom(savableNode, name.trim() || savableNode.label)]);
    setName('');
  };
  const saveChain = () => {
    commit([...presets, chainPresetFrom(track, name.trim() || track.name)]);
    setName('');
  };

  const q = filter.trim().toLowerCase();
  const match = (p: { name: string }) => !q || p.name.toLowerCase().includes(q);
  const modules = useMemo(() => presets.filter((p) => p.kind === 'module'), [presets]);
  const chains = useMemo(() => presets.filter((p): p is ChainPreset => p.kind === 'chain'), [presets]);

  const userRow = (p: UserPreset, onUse: () => void, hint: string) => (
    <div key={p.id} className={rowClass}>
      <button type="button" onClick={onUse} title={hint} className="flex-1 min-w-0 flex items-center gap-1.5 text-left cursor-pointer">
        <Plus className="w-3 h-3 text-zinc-500 shrink-0" />
        <span className="truncate">{p.name}</span>
        <span className="text-[10px] text-zinc-500 shrink-0">
          {p.kind === 'module' ? p.node.label : tr('{0} modules', p.nodes.length)}
        </span>
      </button>
      <button
        type="button"
        onClick={() => commit(presets.filter((x) => x.id !== p.id))}
        title={tr('Delete preset "{0}"', p.name)}
        aria-label={tr('Delete preset {0}', p.name)}
        className="opacity-0 group-hover:opacity-100 focus:opacity-100 text-zinc-500 hover:text-rose-300 cursor-pointer"
      >
        <Trash2 className="w-3 h-3" />
      </button>
    </div>
  );

  const section = (title: string, children: React.ReactNode[]) => (
    <div className="flex flex-col gap-0.5">
      <div className="px-1 text-[10px] font-semibold text-zinc-400">{title}</div>
      {children.length ? children : <div className="px-2 py-1 text-[10px] text-zinc-600">{tr('Nothing here yet')}</div>}
    </div>
  );

  return (
    <div ref={ref} className="relative">
      <button
        id="preset-browser-btn"
        type="button"
        onClick={() => setOpen((o) => !o)}
        title={tr('Save and reuse modules and whole track chains')}
        className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
          open ? 'bg-white/12 text-amber-300 border-white/25' : 'studio-btn text-zinc-100 hover:text-amber-200'
        }`}
      >
        <Library className="w-3 h-3 text-amber-400" />
        <span>{tr('Presets')}</span>
        <ChevronDown className="w-3 h-3 text-zinc-400" />
      </button>

      {open && (
        <div className="absolute right-0 top-8 z-50 w-[300px] max-h-[70vh] overflow-y-auto rounded-lg studio-module border border-transparent p-2.5 flex flex-col gap-2.5 text-xs">
          <div className="flex flex-col gap-1.5">
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={tr('Preset name (optional)')}
              aria-label={tr('Preset name')}
              className="px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-amber-400/50"
            />
            <div className="flex gap-1.5">
              <button
                type="button"
                onClick={saveModule}
                disabled={!savableNode}
                title={savableNode ? tr('Save "{0}" as a module preset', savableNode.label) : tr('Select a module on the canvas first')}
                className="studio-btn flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded text-[10px] font-medium text-zinc-200 hover:text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <Save className="w-3 h-3" />
                {tr('Save module')}
              </button>
              <button
                type="button"
                onClick={saveChain}
                title={tr('Save all modules and cables of {0} as a chain preset', track.name)}
                className="studio-btn flex-1 flex items-center justify-center gap-1 px-2 py-1 rounded text-[10px] font-medium text-zinc-200 hover:text-white cursor-pointer"
              >
                <Boxes className="w-3 h-3" />
                {tr('Save track chain')}
              </button>
            </div>
            {error && <div role="alert" className="text-[10px] text-rose-300">{error}</div>}
          </div>

          <input
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={tr('Filter presets')}
            aria-label={tr('Filter presets')}
            className="px-2 py-1 rounded bg-black/30 border border-white/10 text-[11px] text-zinc-100 placeholder:text-zinc-600 outline-none focus:border-amber-400/50"
          />

          {section(
            tr('My modules'),
            modules.filter(match).map((p) =>
              userRow(p, () => p.kind === 'module' && addNode(track.id, p.node.type, undefined, p.node), `Insert into ${track.name}`),
            ),
          )}
          {section(
            tr('My track chains'),
            chains.filter(match).map((p) => userRow(p, () => addTrackFromChain(p), 'Add as a new track')),
          )}
          {section(
            tr('Factory chains'),
            FACTORY_CHAINS.filter(match).map((p) => (
              <button key={p.id} type="button" onClick={() => addTrackFromChain(p)} title={tr('Add as a new track')} className={`${rowClass} cursor-pointer text-left`}>
                <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
                <span className="truncate flex-1">{p.name}</span>
                <span className="text-[10px] text-zinc-500 shrink-0">{p.nodes.length} {tr('modules')}</span>
              </button>
            )),
          )}
        </div>
      )}
    </div>
  );
};
