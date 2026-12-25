import React, { useEffect, useState } from 'react';
import { Boxes, Plus, Search } from 'lucide-react';
import { SYNTH_SOUNDS } from '../NodeEditor/instruments';
import { strudelEngine } from '../../engine/strudelEngine';
import { LIBRARY_PRESETS } from '../../store/presetLibrary';
import { FACTORY_CHAINS, loadUserPresets, type UserPreset } from '../../store/userPresets';
import { useProjectStore } from '../../store/useProjectStore';
import { NODE_TEMPLATES, type NodeCategory, type PatchNodeType } from '../../types/project';
import { hintProps } from '../../tooltips';
import { SampleBrowser } from '../SamplesPopover';
import { tr } from '../../i18n';

type Tab = 'samples' | 'presets' | 'modules';
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'samples', label: 'Samples' },
  { id: 'presets', label: 'Presets' },
  { id: 'modules', label: 'Modules' },
];

const CATEGORY_LABEL: Record<NodeCategory, string> = {
  source: 'Sources',
  combine: 'Combine',
  transform: 'Transform',
  fx: 'Effects',
  mod: 'Modulation',
  output: 'Output',
};

const rowClass =
  'w-full flex items-center gap-1.5 px-2 py-1 rounded text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer text-left';

const Section: React.FC<{ title: string; empty?: string; children: React.ReactNode[] }> = ({ title, empty, children }) => (
  <div className="flex flex-col gap-0.5">
    <div className="px-1 text-[10px] font-semibold text-zinc-400">{title}</div>
    {children.length ? children : <div className="px-2 py-1 text-[10px] text-zinc-600">{empty ?? tr('Nothing here yet')}</div>}
  </div>
);

const SearchBox: React.FC<{ value: string; onChange: (v: string) => void; label: string }> = ({ value, onChange, label }) => (
  <div className="relative shrink-0">
    <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-500" aria-hidden="true" />
    <input
      type="search"
      value={value}
      aria-label={label}
      placeholder={label}
      onChange={(e) => onChange(e.target.value)}
      className="w-full studio-well border border-white/12 rounded pl-7 pr-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/70"
    />
  </div>
);

const matcher = (query: string) => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return (name: string) => words.every((w) => name.toLowerCase().includes(w));
};

/** Saved chains and modules (the patcher's Presets menu), factory chains and the genre starter projects. */
const PresetsTab: React.FC = () => {
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const addNode = useProjectStore((s) => s.addNode);
  const addTrackFromChain = useProjectStore((s) => s.addTrackFromChain);
  const loadPreset = useProjectStore((s) => s.loadPreset);
  const [user, setUser] = useState<UserPreset[]>(loadUserPresets);
  const [query, setQuery] = useState('');

  // The patcher saves into the same storage: pick up its changes when the user comes back
  useEffect(() => {
    const refresh = () => setUser(loadUserPresets());
    window.addEventListener('focus', refresh);
    return () => window.removeEventListener('focus', refresh);
  }, []);

  const match = matcher(query);
  const chains = user.filter((p) => p.kind === 'chain' && match(p.name));
  const modules = user.filter((p) => p.kind === 'module' && match(p.name));

  const startProject = async (id: string, name: string) => {
    // await: the desktop app's confirm() returns a promise
    if (await window.confirm(tr('Replace the current project with “{0}”? Ctrl+Z brings it back.', name))) loadPreset(id);
  };

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2" onPointerEnter={() => setUser(loadUserPresets())}>
      <SearchBox value={query} onChange={setQuery} label={tr('Filter presets')} />
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5">
        <Section title={tr('My track chains')} empty={tr("Save one from the patcher's Presets menu")}>
          {chains.map((p) =>
            p.kind === 'chain' ? (
              <button key={p.id} type="button" onClick={() => addTrackFromChain(p)} {...hintProps(tr('{0}: add as a new track', p.name))} className={rowClass}>
                <Plus className="w-3 h-3 text-zinc-500 shrink-0" />
                <span className="truncate flex-1">{p.name}</span>
                <span className="text-[10px] text-zinc-500 shrink-0">{p.nodes.length} {tr('modules')}</span>
              </button>
            ) : null,
          )}
        </Section>
        <Section title={tr('My modules')} empty={tr('Select a module in the patcher, then Presets > Save module')}>
          {modules.map((p) =>
            p.kind === 'module' ? (
              <button
                key={p.id}
                type="button"
                onClick={() => addNode(selectedTrackId, p.node.type, undefined, p.node)}
                {...hintProps(tr('{0}: insert into the selected track', p.name))}
                className={rowClass}
              >
                <Plus className="w-3 h-3 text-zinc-500 shrink-0" />
                <span className="truncate flex-1">{p.name}</span>
                <span className="text-[10px] text-zinc-500 shrink-0">{p.node.label}</span>
              </button>
            ) : null,
          )}
        </Section>
        <Section title={tr('Factory chains')}>
          {FACTORY_CHAINS.filter((p) => match(p.name)).map((p) => (
            <button key={p.id} type="button" onClick={() => addTrackFromChain(p)} {...hintProps(tr('{0}: add as a new track', p.name))} className={rowClass}>
              <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: p.color }} />
              <span className="truncate flex-1">{p.name}</span>
              <span className="text-[10px] text-zinc-500 shrink-0">{p.nodes.length} {tr('modules')}</span>
            </button>
          ))}
        </Section>
        <Section title={tr('Genre starters')}>
          {LIBRARY_PRESETS.filter((p) => match(p.name)).map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => startProject(p.id, p.name)}
              {...hintProps(tr('{0}: {1} BPM, {2} tracks', p.name, p.bpm, p.tracks.length), { shortcut: tr('Replaces the project'), tone: 'warn' })}
              className={rowClass}
            >
              <Boxes className="w-3 h-3 text-amber-400 shrink-0" />
              <span className="truncate flex-1">{p.name}</span>
              <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">{p.bpm}</span>
            </button>
          ))}
        </Section>
      </div>
    </div>
  );
};

/** Patch modules to add to the selected track, and one-click starting sounds for its Synth Voice. */
const ModulesTab: React.FC = () => {
  const track = useProjectStore((s) => s.project.tracks.find((t) => t.id === s.selectedTrackId) ?? s.project.tracks[0]);
  const addNode = useProjectStore((s) => s.addNode);
  const updateNodeParam = useProjectStore((s) => s.updateNodeParam);
  const [query, setQuery] = useState('');
  const match = matcher(query);

  const voice = track?.nodes.find((n) => n.type === 'synthVoice');
  const types = (Object.keys(NODE_TEMPLATES) as PatchNodeType[]).filter(
    (t) => t !== 'trackOut' && match(`${NODE_TEMPLATES[t].label} ${tr(NODE_TEMPLATES[t].label)} ${tr(NODE_TEMPLATES[t].shortDesc)}`),
  );
  const categories = [...new Set(types.map((t) => NODE_TEMPLATES[t].category))];

  return (
    <div className="flex-1 min-h-0 flex flex-col gap-2">
      <SearchBox value={query} onChange={setQuery} label={tr('Filter modules')} />
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col gap-2.5">
        {categories.map((cat) => (
          <Section key={cat} title={CATEGORY_LABEL[cat] ?? cat}>
            {types
              .filter((t) => NODE_TEMPLATES[t].category === cat)
              .map((t) => (
                <button
                  key={t}
                  type="button"
                  disabled={!track}
                  onClick={() => track && addNode(track.id, t)}
                  {...hintProps(`${tr(NODE_TEMPLATES[t].label)}: ${tr(NODE_TEMPLATES[t].shortDesc)}`, { shortcut: track ? tr('Adds to {0}', track.name) : undefined })}
                  className={`${rowClass} disabled:opacity-40`}
                >
                  <Plus className="w-3 h-3 text-zinc-500 shrink-0" />
                  <span className="truncate">{tr(NODE_TEMPLATES[t].label)}</span>
                </button>
              ))}
          </Section>
        ))}
        {(!query || SYNTH_SOUNDS.some((s) => match(s.label))) && (
          <Section title={tr('Synth sounds')} empty="">
            {SYNTH_SOUNDS.filter((s) => match(s.label)).map((s) => (
              <button
                key={s.label}
                type="button"
                disabled={!voice}
                onClick={() => voice && track && updateNodeParam(track.id, voice.id, s.params, true)}
                {...hintProps(tr('{0}: start the Synth Voice from this sound', s.label), {
                  shortcut: voice ? undefined : tr('The selected track has no Synth Voice'),
                })}
                className={`${rowClass} disabled:opacity-40`}
              >
                <span className="truncate">{s.label}</span>
              </button>
            ))}
          </Section>
        )}
      </div>
    </div>
  );
};

/** FL-style browser on the left: samples (click to audition, drag onto lanes), presets and modules. */
export const SmartBrowserDock: React.FC = () => {
  const [tab, setTab] = useState<Tab>('samples');
  const [, setReady] = useState(0);

  // Sample names come from the engine: refresh once audio has loaded the packs
  useEffect(() => strudelEngine.onSoundsChange(() => setReady((n) => n + 1)), []);

  return (
    <aside aria-label={tr('Browser')} className="h-full w-full flex flex-col min-h-0 bg-[var(--surface-1)] select-none">
      <div role="tablist" aria-label={tr('Browser sections')} className="shrink-0 h-8 flex items-stretch px-1.5 gap-0.5 border-b border-white/[0.06]">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`relative px-2.5 text-[11px] font-semibold cursor-pointer transition-colors ${
              tab === t.id ? 'text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr(t.label)}
            {tab === t.id && <span className="absolute bottom-0 left-1 right-1 h-[2px] bg-amber-400" />}
          </button>
        ))}
      </div>
      <div className="flex-1 min-h-0 flex flex-col p-2">
        {tab === 'samples' ? <SampleBrowser dock /> : tab === 'presets' ? <PresetsTab /> : <ModulesTab />}
      </div>
    </aside>
  );
};
