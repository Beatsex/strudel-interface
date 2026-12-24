import React, { useEffect } from 'react';
import { Redo2, Undo2 } from 'lucide-react';
import { redo, undo, useHistoryStore } from '../store/history';
import { tr } from '../i18n';

const btn =
  'studio-btn p-1.5 rounded text-zinc-300 hover:text-white cursor-pointer disabled:opacity-35 disabled:cursor-default';

export const UndoRedoButtons: React.FC = () => {
  const canUndo = useHistoryStore((s) => s.canUndo);
  const canRedo = useHistoryStore((s) => s.canRedo);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== 'z' && key !== 'y') return;
      const t = e.target as HTMLElement | null;
      // Leave native text undo alone inside fields (code tracks, renames).
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      if (key === 'y' || e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <button id="undo-btn" type="button" onClick={undo} disabled={!canUndo} title={tr('Undo (Ctrl+Z)')} aria-label={tr('Undo')} className={btn}>
        <Undo2 className="w-3.5 h-3.5" />
      </button>
      <button id="redo-btn" type="button" onClick={redo} disabled={!canRedo} title={tr('Redo (Ctrl+Shift+Z)')} aria-label={tr('Redo')} className={btn}>
        <Redo2 className="w-3.5 h-3.5" />
      </button>
    </>
  );
};
