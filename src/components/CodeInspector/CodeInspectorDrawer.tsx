import React, { useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Check, Copy, ExternalLink } from 'lucide-react';
import { buildStrudelUrl } from '../../compiler/compileProject';

interface CodeInspectorDrawerProps {
  cleanCode: string;
  runtimeCode: string;
  warnings: string[];
  evalError: string | null;
}

export const CodeInspectorDrawer: React.FC<CodeInspectorDrawerProps> = React.memo(({
  cleanCode,
  runtimeCode,
  warnings,
  evalError,
}) => {
  const [viewMode, setViewMode] = useState<'clean' | 'runtime'>('clean');
  const [copied, setCopied] = useState(false);

  const displayedCode = viewMode === 'clean' ? cleanCode : runtimeCode;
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

  return (
    <aside className="w-[320px] xl:w-[370px] shrink-0 bg-[#0d1118] border-l border-[#1f2633] flex flex-col min-h-0">
      {/* Header */}
      <div className="h-9 px-3 border-b border-[#1f2633] flex items-center justify-between gap-2 select-none">
        <div className="flex items-center bg-[#090c12] border border-[#222a3a] rounded p-0.5">
          <button
            type="button"
            onClick={() => setViewMode('clean')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'clean'
                ? 'bg-cyan-500/20 text-cyan-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Clean Strudel
          </button>
          <button
            type="button"
            onClick={() => setViewMode('runtime')}
            className={`px-2 py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer ${
              viewMode === 'runtime'
                ? 'bg-emerald-500/20 text-emerald-200'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Runtime (ref)
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={handleCopy}
            title="Copy compiled Strudel code"
            className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium bg-[#182030] hover:bg-[#232f46] text-slate-200 border border-[#263248] transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
            <span>{copied ? 'Copied' : 'Copy'}</span>
          </button>
          <a
            href={strudelUrl}
            target="_blank"
            rel="noopener noreferrer"
            title="Open clean Strudel code in strudel.cc"
            className="flex items-center gap-1 px-2 py-1 rounded text-[10px] font-medium bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-200 border border-cyan-500/35 transition-colors"
          >
            <ExternalLink className="w-3 h-3" />
            <span>strudel.cc</span>
          </a>
        </div>
      </div>

      {/* Eval Error Banner */}
      {evalError && (
        <div className="px-3 py-2 bg-rose-950/60 border-b border-rose-500/40 flex items-start gap-2 text-[11px] text-rose-200">
          <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="font-semibold text-rose-300">Strudel Eval Error (previous pattern kept playing)</div>
            <div className="font-mono text-[10px] text-rose-200/90 break-words mt-0.5">
              {evalError}
            </div>
          </div>
        </div>
      )}

      {/* Compiler Warnings */}
      {warnings.length > 0 && (
        <div className="px-3 py-1.5 bg-amber-950/40 border-b border-amber-500/30 flex flex-col gap-1 text-[10px] text-amber-200">
          {warnings.map((w, i) => (
            <div key={i} className="flex items-center gap-1.5">
              <AlertTriangle className="w-3 h-3 text-amber-400 shrink-0" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Code Viewer */}
      <div className="flex-1 overflow-auto p-3 bg-[#090c12]">
        <pre className="m-0 font-mono text-[11px] leading-relaxed text-slate-200 whitespace-pre-wrap break-words">
          {displayedCode}
        </pre>
      </div>

      {/* Attribution Footer (AGPL-3.0 & Strudel FAQ compliance) */}
      <div className="px-3 py-1.5 bg-[#10141d] border-t border-[#1f2633] flex items-center justify-between text-[10px] text-slate-500">
        <span>
          Audio &amp; pattern engine:{' '}
          <a
            href="https://strudel.cc"
            target="_blank"
            rel="noopener noreferrer"
            className="text-slate-400 hover:text-cyan-300 underline decoration-slate-600"
          >
            Strudel
          </a>{' '}
          (AGPL-3.0)
        </span>
        <span className="font-mono">
          {displayedCode.split('\n').length} lines
        </span>
      </div>
    </aside>
  );
});
