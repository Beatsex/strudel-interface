import React, { useMemo, useState } from 'react';
import { saveFile } from '../../platform/saveFile';
import { AlertCircle, AlertTriangle, Check, Copy, Download, ExternalLink } from 'lucide-react';
import { buildStrudelUrl, type ClipRange } from '../../compiler/compileProject';
import { CodeView } from './CodeView';
import { OutputPanel } from './OutputPanel';
import { tr } from '../../i18n';

interface CodeInspectorDrawerProps {
  projectName: string;
  cleanCode: string;
  clipRanges: ClipRange[];
  /** The selected Clip's part of the clean code, if it has one. */
  selectedClip?: ClipRange;
  runtimeCode: string;
  warnings: string[];
  evalError: string | null;
  isPlaying: boolean;
}

export const CodeInspectorDrawer: React.FC<CodeInspectorDrawerProps> = React.memo(({
  projectName,
  cleanCode,
  clipRanges,
  selectedClip,
  runtimeCode,
  warnings,
  evalError,
  isPlaying,
}) => {
  const [viewMode, setViewMode] = useState<'clean' | 'runtime' | 'output'>('clean');
  const [copied, setCopied] = useState(false);

  const displayedCode = viewMode === 'runtime' ? runtimeCode : cleanCode;
  const strudelUrl = useMemo(() => buildStrudelUrl(cleanCode), [cleanCode]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(displayedCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const handleDownload = () => {
    const slug = projectName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'pattern';
    const blob = new Blob([cleanCode], { type: 'text/javascript;charset=utf-8' });
    saveFile(blob, `${slug}.strudel.js`, [{ name: tr('Strudel code'), extensions: ['js'] }]).catch((err) =>
      console.error('[saveFile] could not save code', err),
    );
  };

  return (
    <aside
      aria-label={tr('Compiled Strudel Code Inspector')}
      className="flex-1 min-w-0 bg-[var(--surface-well)] flex flex-col min-h-0"
    >
      {/* Header */}
      <div className="@container h-9 px-3 studio-chassis border-b border-transparent flex items-center justify-between gap-2 select-none">
        <div className="flex items-center studio-well border border-transparent rounded p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('clean')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'clean'
                ? 'bg-white/12 text-amber-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('Code')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('runtime')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'runtime'
                ? 'bg-white/12 text-emerald-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('Runtime')}
          </button>
          <button
            type="button"
            onClick={() => setViewMode('output')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'output'
                ? 'bg-white/12 text-sky-300'
                : 'text-zinc-400 hover:text-zinc-200'
            }`}
          >
            {tr('Output')}
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            id="copy-strudel-btn"
            type="button"
            onClick={handleCopy}
            title={tr('Copy compiled Strudel code')}
            className="studio-btn flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium text-zinc-200 cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span className="sr-only">{copied ? tr('Copied') : tr('Copy')}</span>
          </button>
          <button
            id="download-strudel-btn"
            type="button"
            onClick={handleDownload}
            title={tr('Download standalone .strudel.js file for strudel.cc')}
            className="studio-btn p-1 rounded text-zinc-200 cursor-pointer"
          >
            <Download className="w-3 h-3" />
          </button>
          <a
            id="open-strudel-link"
            href={strudelUrl}
            target="_blank"
            rel="noopener noreferrer"
            title={tr('Open standalone code directly in strudel.cc')}
            className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            <span className="sr-only @[300px]:not-sr-only">{tr('strudel.cc')}</span>
          </a>
        </div>
      </div>

      {/* Eval Error Banner */}
      {evalError && (
        <div className="px-3 py-2 bg-rose-950/60 border-b border-rose-500/35 flex items-start gap-2 text-[11px] text-rose-200">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-semibold text-rose-300">{tr('Strudel Eval Error (previous pattern kept playing)')}</div>
            <div className="font-mono text-[10px] text-rose-200/90 break-words mt-0.5">
              {evalError}
            </div>
          </div>
        </div>
      )}

      {/* Compiler Warnings */}
      {warnings.length > 0 && (
        <div className="screen px-3 py-1.5 bg-amber-950/40 border-b border-amber-500/30 flex flex-col gap-1 text-[10px] text-amber-200">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Code Viewer or Output panel (visuals, MIDI/OSC/Hydra routing) */}
      {viewMode === 'output' ? (
        <div className="flex-1 overflow-auto">
          <OutputPanel isPlaying={isPlaying} />
        </div>
      ) : (
        <CodeView
          key={viewMode}
          code={displayedCode}
          clips={viewMode === 'clean' ? clipRanges : undefined}
          mark={viewMode === 'clean' ? selectedClip : undefined}
          isPlaying={isPlaying}
        />
      )}

      {/* Attribution Footer (AGPL-3.0 & Strudel FAQ compliance) */}
      <footer className="px-3 py-1.5 studio-chassis border-t border-transparent flex items-center justify-between text-[10px] text-zinc-500">
        <span>
          {tr('Audio & pattern engine:')}{' '}
          <a
            href="https://strudel.cc"
            target="_blank"
            rel="noopener noreferrer"
            className="text-zinc-400 hover:text-amber-300 underline decoration-zinc-600"
          >
            {tr('Strudel')}
          </a>{' '}
          {tr('(AGPL-3.0)')}
        </span>
        <span className="font-mono tabular-nums">
          {displayedCode.split('\n').length} {tr('lines')}
        </span>
      </footer>
    </aside>
  );
});
