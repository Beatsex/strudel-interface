import React, { useEffect, useMemo, useState } from 'react';
import { openFiles } from '../platform/openFile';
import { useDismiss, useMenu } from './useMenu';
import { Copy, FileAudio, Link2, Plus, Search, Trash2, Upload, Volume2, X } from 'lucide-react';
import { filterSounds, type SampleSound } from '../engine/sampleCatalog';
import { strudelEngine } from '../engine/strudelEngine';
import { startSampleDrag } from './Browser/dnd';
import { useProjectStore } from '../store/useProjectStore';
import { addLocalSample, removeSample, useMissingSamples } from '../store/localSamples';
import { sanitizeSampleName, type CustomSampleSource } from '../types/project';
import { tr, trNodes } from '../i18n';

const EMPTY_SAMPLES: CustomSampleSource[] = [];
// shortcut: renders the first matches only, add list virtualization if people need to scroll thousands
const MAX_RESULTS = 120;

/**
 * Searchable list of every loaded sound, with preview and copy-name. Rows can be dragged out.
 * `dock`: fills its panel, and one click on a row auditions it.
 */
export const SampleBrowser: React.FC<{ dock?: boolean }> = ({ dock = false }) => {
  const [sounds, setSounds] = useState<SampleSound[]>(() => strudelEngine.listSampleSounds());
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState('');

  const loadPacks = async () => {
    setLoading(true);
    setLoadError('');
    try {
      if (!(await strudelEngine.loadSamplePacks())) {
        setLoadError(tr('Could not reach the GitHub sample packs. Check your connection and try again.'));
      }
    } catch (err) {
      setLoadError(tr('Audio could not start: {0}', err instanceof Error ? err.message : tr('unknown error')));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    // A pack registers each sound separately; coalesce the burst into one update per frame.
    let frame = 0;
    const off = strudelEngine.onSoundsChange(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => setSounds(strudelEngine.listSampleSounds()));
    });
    return () => {
      off();
      cancelAnimationFrame(frame);
    };
  }, []);

  const matches = useMemo(() => filterSounds(sounds, query), [sounds, query]);

  const copyName = async (name: string) => {
    try {
      await navigator.clipboard.writeText(name);
      setCopied(tr('Copied “{0}”', name));
    } catch {
      setCopied(tr('Could not copy, select the name instead'));
    }
  };

  const loader = (
    <div className="flex items-center justify-between gap-2">
      <span role="status" className={`text-[11px] ${loadError ? 'text-rose-300' : 'text-zinc-400'}`}>
        {loading ? tr('Loading the GitHub sample packs…') : loadError || tr('The GitHub sample packs load when audio starts.')}
      </span>
      <button
        type="button"
        disabled={loading}
        onClick={() => void loadPacks()}
        className="studio-btn px-2.5 py-1.5 rounded text-[11px] font-medium text-zinc-100 disabled:opacity-45 cursor-pointer shrink-0"
      >
        {loadError ? tr('Try again') : tr('Load packs')}
      </button>
    </div>
  );
  if (sounds.length === 0) return loader;

  return (
    <div className={`flex flex-col gap-1.5 ${dock ? 'flex-1 min-h-0' : ''}`}>
      {sounds.every((s) => s.pack === 'local') && loader}
      <label htmlFor="sample-search-input" className="text-[10px] font-semibold text-zinc-400">
        {tr('Browse')} {sounds.length.toLocaleString()} {tr('sounds')}
      </label>
      <div className="relative">
        <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-zinc-500" aria-hidden="true" />
        <input
          id="sample-search-input"
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={tr('Search: kick, 909 hh, uzu…')}
          className="w-full studio-well border border-white/12 rounded pl-7 pr-2 py-1.5 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/70"
        />
      </div>
      <ul className={`overflow-y-auto flex flex-col ${dock ? 'flex-1 min-h-0' : 'max-h-64'}`} aria-label={tr('Sounds')}>
        {matches.slice(0, MAX_RESULTS).map((snd) => (
          <li
            key={snd.name}
            draggable
            onDragStart={(e) => startSampleDrag(e, snd.name)}
            onClick={dock ? () => void strudelEngine.audition({ kind: 'drums', token: snd.name }) : undefined}
            title={dock ? tr('Click to audition, drag onto a step sequencer lane or a drum track') : tr('Drag onto a step sequencer lane')}
            className={`group flex items-center gap-1.5 px-1 py-0.5 rounded hover:bg-white/[0.04] ${dock ? 'cursor-pointer active:bg-white/[0.08]' : ''}`}
          >
            <button
              type="button"
              aria-label={tr('Preview {0}', snd.name)}
              title={tr('Preview')}
              onClick={(e) => {
                e.stopPropagation();
                void strudelEngine.audition({ kind: 'drums', token: snd.name });
              }}
              className="p-1.5 rounded text-zinc-400 hover:text-amber-300 hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              <Volume2 className="w-3.5 h-3.5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="font-mono text-[11px] text-zinc-100 truncate">{snd.name}</div>
              <div className="text-[10px] text-zinc-400 truncate">
                {snd.count} {snd.count === 1 ? tr('sample') : tr('samples')}, {snd.pack}
              </div>
            </div>
            <button
              type="button"
              aria-label={tr('Copy name {0}', snd.name)}
              title={tr('Copy name')}
              onClick={(e) => {
                e.stopPropagation();
                void copyName(snd.name);
              }}
              className="p-1.5 rounded text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.06] cursor-pointer shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
            </button>
          </li>
        ))}
        {matches.length === 0 && <li className="px-1 py-2 text-[11px] text-zinc-400">{tr('No sound matches “{0}”.', query)}</li>}
      </ul>
      <div className="flex justify-between text-[10px] text-zinc-400">
        <span>{matches.length > MAX_RESULTS ? tr('Showing {0} of {1}, refine the search', MAX_RESULTS, matches.length.toLocaleString()) : tr('{0} shown', matches.length.toLocaleString())}</span>
        <span role="status" aria-live="polite">{copied}</span>
      </div>
    </div>
  );
};

export const SamplesPopover: React.FC = () => {
  const customSamples = useProjectStore((s) => s.project.customSamples ?? EMPTY_SAMPLES);
  const addCustomSample = useProjectStore((s) => s.addCustomSample);
  const missing = useMissingSamples((s) => s.ids);

  const [open, setOpen] = useMenu();
  const ref = useDismiss<HTMLDivElement>(open, setOpen);
  const [urlInput, setUrlInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleAddUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await strudelEngine.loadSampleUrl(trimmed);
      addCustomSample({ kind: 'url', url: trimmed });
      setUrlInput('');
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Failed to load sample pack URL'));
    } finally {
      setBusy(false);
    }
  };

  const handleUploadFiles = async () => {
    let files: File[];
    try {
      files = await openFiles({
        accept: 'audio/*',
        multiple: true,
        filters: [{ name: 'Audio', extensions: ['wav', 'mp3', 'ogg', 'flac', 'm4a', 'aac', 'aif', 'aiff', 'webm'] }],
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Could not open audio files'));
      return;
    }
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await strudelEngine.unlockAudio();
      const usedNames = new Set(customSamples.flatMap((s) => (s.kind === 'file' ? [s.name] : [])));
      const lost = customSamples.flatMap((s) => (s.kind === 'file' && missing.includes(s.id) ? [s] : []));
      const notStored: string[] = [];
      for (const file of files) {
        // Adding a missing sample's file again repairs it instead of adding a second one
        const lostIdx = lost.findIndex((s) => s.fileName === file.name);
        if (lostIdx >= 0) {
          const [sample] = lost.splice(lostIdx, 1);
          if (!(await addLocalSample(sample.name, file, sample.id))) notStored.push(file.name);
          continue;
        }
        const base = sanitizeSampleName(file.name);
        let name = base;
        let idx = 2;
        while (usedNames.has(name)) {
          name = `${base}_${idx}`;
          idx += 1;
        }
        usedNames.add(name);
        if (!(await addLocalSample(name, file))) notStored.push(file.name);
      }
      if (notStored.length) {
        setError(tr('Could not store {0} in this browser. It plays until you close this tab.', notStored.join(', ')));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : tr('Failed to load local audio file'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={ref} className="relative">
      <button
        id="samples-toggle-btn"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        title={tr('Load custom Strudel sample packs or local audio files')}
        className={`flex items-center gap-1.5 px-1.5 min-[1500px]:px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
          open || customSamples.length > 0
            ? 'bg-white/10 text-amber-300 border-white/20'
            : 'studio-btn text-zinc-300 hover:text-white'
        }`}
      >
        <FileAudio className="w-3.5 h-3.5" />
        <span className="hidden min-[1500px]:inline">{tr('Samples')}</span>
        {customSamples.length > 0 && (
          <span className="hidden min-[1500px]:inline px-1 rounded bg-amber-500/20 text-[10px] font-mono text-amber-200 tabular-nums">
            {customSamples.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[400px] rounded-lg studio-module border border-transparent p-3.5 flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-zinc-100">{tr('Samples')}</span>
            <button
              type="button"
              aria-label={tr('Close samples')}
              onClick={() => setOpen(false)}
              className="p-0.5 rounded text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <SampleBrowser />

          {/* Sample Pack URL form (exported directly to strudel.cc!) */}
          <form onSubmit={(e) => void handleAddUrl(e)} className="flex flex-col gap-1.5 pt-2.5">
            <label
              htmlFor="sample-pack-url-input"
              className="text-[10px] font-semibold text-zinc-400"
            >
              {tr('Add a sample pack (GitHub repo or strudel.json URL)')}
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="sample-pack-url-input"
                type="text"
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder={tr('github:user/repo, https://.../strudel.json, local:')}
                className="flex-1 studio-well border border-white/12 rounded px-2 py-1 font-mono text-[11px] text-amber-200 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/70"
              />
              <button
                type="submit"
                disabled={busy || !urlInput.trim()}
                className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-40 cursor-pointer"
              >
                <Plus className="w-3 h-3" />
                {tr('Load')}
              </button>
            </div>
          </form>

          {/* Local audio files upload */}
          <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-transparent">
            <div>
              <div className="text-[11px] font-medium text-zinc-200">{tr('Your audio files')}</div>
              <div className="text-[10px] text-zinc-400">
                {tr('Plays immediately here as a Strudel sound name')}
              </div>
            </div>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleUploadFiles()}
              className="studio-btn flex items-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium text-zinc-100 disabled:opacity-45 cursor-pointer shrink-0"
            >
              <Upload className="w-3 h-3 text-emerald-400" />
              {tr('Add Audio')}
            </button>
          </div>

          {error && (
            <div role="alert" className="px-2 py-1.5 rounded bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
              {error}
            </div>
          )}

          {/* Loaded custom samples list */}
          {customSamples.length > 0 ? (
            <div className="max-h-44 overflow-y-auto flex flex-col gap-1 pt-2 border-t border-transparent">
              {customSamples.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between gap-2 px-2 py-1.5 rounded studio-well border border-transparent"
                >
                  {s.kind === 'url' ? (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <Link2 className="w-3 h-3 text-amber-400 shrink-0" />
                      <span className="font-mono text-[10px] text-amber-200 truncate" title={s.url}>
                        {s.url}
                      </span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5 min-w-0">
                      <button
                        type="button"
                        aria-label={tr('Audition {0}', s.name)}
                        onClick={() => void strudelEngine.audition({ kind: 'drums', token: s.name })}
                        title={tr('Audition "{0}"', s.name)}
                        className="studio-btn p-1 rounded text-zinc-300 hover:text-amber-300 cursor-pointer shrink-0"
                      >
                        <Volume2 className="w-3 h-3" />
                      </button>
                      <div className="min-w-0">
                        <div className="font-mono text-[11px] text-emerald-300 truncate">
                          {s.name}
                        </div>
                        <div className="text-[10px] text-zinc-500 truncate">{s.fileName}</div>
                        {missing.includes(s.id) && (
                          <div className="text-[10px] text-rose-300">{tr('Audio missing. Add the file again.')}</div>
                        )}
                      </div>
                    </div>
                  )}
                  <button
                    type="button"
                    aria-label={tr('Remove custom sample')}
                    onClick={() => removeSample(s.id)}
                    className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-[10px] text-zinc-500 leading-relaxed pt-2 border-t border-transparent">
              {trNodes(
                'Use any loaded sample name directly in a Step Sequencer lane, Drum Pattern, or Note Pattern (e.g. {0}).',
                <code className="text-zinc-300">s(&quot;my_kick&quot;)</code>,
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
