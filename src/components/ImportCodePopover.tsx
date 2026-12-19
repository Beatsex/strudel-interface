import React, { useMemo, useState } from 'react';
import { ClipboardPaste, X } from 'lucide-react';
import { parseStrudelCode } from '../compiler/importStrudel';
import { strudelEngine } from '../engine/strudelEngine';
import { useProjectStore } from '../store/useProjectStore';

export const ImportCodePopover: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [replace, setReplace] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = useMemo(() => parseStrudelCode(code), [code]);
  const beatsPerCycle = useProjectStore((s) => s.project.beatsPerCycle);

  const handleImport = async () => {
    const store = useProjectStore.getState();
    const oldTrackIds = replace ? store.project.tracks.map((t) => t.id) : [];
    setBusy(true);
    setError(null);
    const failed: string[] = [];
    for (const url of parsed.samples) {
      try {
        await strudelEngine.loadSampleUrl(url);
        store.addCustomSample({ kind: 'url', url });
      } catch {
        failed.push(url);
      }
    }
    if (parsed.cpm) store.setBpm(parsed.cpm * store.project.beatsPerCycle);
    for (const t of parsed.tracks) {
      store.addTrackFromChain({
        id: '',
        kind: 'chain',
        name: t.name,
        nodes: [
          { id: 'src', type: 'rawCode', label: 'Imported Code', position: { x: 60, y: 100 }, params: { code: t.code } },
          { id: 'out', type: 'trackOut', label: 'Track Out', position: { x: 460, y: 130 }, params: {} },
        ],
        edges: [{ id: 'e', source: 'src', target: 'out' }],
      });
      const { selectedTrackId, selectedClipId, project } = useProjectStore.getState();
      // A pasted song loops forever on strudel.cc, so let its clip span the whole arrangement.
      if (selectedClipId) store.updateClip(selectedTrackId, selectedClipId, { startBar: 0, lengthBars: project.totalBars });
      if (t.muted) store.updateTrackMixer(selectedTrackId, { muted: true });
    }
    // Old tracks go last: deleteTrack refuses to remove a project's only track.
    oldTrackIds.forEach((id) => store.deleteTrack(id));
    setBusy(false);
    if (failed.length > 0) {
      setError(`Tracks imported, but these sample packs failed to load: ${failed.join(', ')}`);
      return;
    }
    setCode('');
    setOpen(false);
  };

  return (
    <div className="relative">
      <button
        id="import-code-toggle-btn"
        type="button"
        onClick={() => setOpen((o) => !o)}
        title="Paste code from strudel.cc and turn it into tracks"
        className={`flex items-center gap-1.5 px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
          open ? 'bg-white/10 text-amber-300 border-white/20' : 'studio-btn text-zinc-300 hover:text-white'
        }`}
      >
        <ClipboardPaste className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Import</span>
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[420px] rounded-lg studio-module border border-white/15 p-3.5 flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-zinc-100">Import from strudel.cc</span>
            <button
              type="button"
              aria-label="Close"
              onClick={() => setOpen(false)}
              className="p-0.5 rounded text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <label htmlFor="import-code-input" className="text-[10px] text-zinc-400 leading-relaxed">
            Paste Strudel code or a strudel.cc share link. Each <code className="text-zinc-300">$:</code> block or{' '}
            <code className="text-zinc-300">stack()</code> layer becomes its own track.
          </label>
          <textarea
            id="import-code-input"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            spellCheck={false}
            rows={10}
            placeholder={'setcpm(30)\n$: s("bd*4").bank("RolandTR909")\n$: note("c2 eb2 g2").s("sawtooth")'}
            className="studio-well border border-white/12 rounded px-2 py-1.5 font-mono text-[11px] text-amber-200 placeholder:text-zinc-600 focus:outline-none focus:border-amber-400/70 resize-y"
          />

          {code.trim() && (
            <div className="text-[10px] text-zinc-400 leading-relaxed">
              {parsed.tracks.length === 0
                ? 'No pattern found.'
                : `${parsed.tracks.length} track${parsed.tracks.length > 1 ? 's' : ''}: ${parsed.tracks.map((t) => t.name).join(', ')}`}
              {parsed.cpm !== undefined && ` · tempo ${Math.round(parsed.cpm * beatsPerCycle)} BPM`}
              {parsed.samples.length > 0 && ` · ${parsed.samples.length} sample pack(s)`}
              {parsed.skipped.length > 0 && (
                <div className="text-amber-300/80" title={parsed.skipped.join('\n')}>
                  Not imported: {parsed.skipped.map((s) => s.split('\n')[0].slice(0, 40)).join(', ')}
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="px-2 py-1.5 rounded bg-rose-500/15 border border-rose-500/35 text-[11px] text-rose-200">
              {error}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
              <input type="checkbox" checked={replace} onChange={(e) => setReplace(e.target.checked)} />
              Replace current tracks
            </label>
            <button
              type="button"
              disabled={busy || parsed.tracks.length === 0}
              onClick={() => void handleImport()}
              className="px-3 py-1 rounded text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-40 cursor-pointer"
            >
              Import
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
