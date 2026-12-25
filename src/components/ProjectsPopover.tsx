import React, { useState } from 'react';
import { LocalFilesNote } from './LocalFilesNote';
import { useDismiss, useMenu } from './useMenu';
import { FolderInput, FolderOpen, Link2, Save, Trash2, X } from 'lucide-react';
import { readLiveFolder } from '../platform/openProjectFile';
import { pickFolder } from '../platform/readFolder';
import { chooseLiveSet } from './LiveSetChooser';
import { PRESET_PROJECTS } from '../store/presets';
import { useProjectStore } from '../store/useProjectStore';
import {
  buildShareUrl,
  deleteSavedProject,
  listSavedProjects,
  saveProject,
  type SavedProject,
} from '../store/persistence';
import { freeSamplesOf } from '../store/localSamples';
import { tr, trMessage } from '../i18n';

/** Save the open project under `name` (default: its own name). Throws when browser storage is full. */
export function saveCurrentProject(name = useProjectStore.getState().project.name): SavedProject[] {
  const { project, snapshots } = useProjectStore.getState();
  // A saved copy of a preset becomes its own project, so the preset picker stops showing the preset.
  const id = PRESET_PROJECTS.some((p) => p.id === project.id) ? `prj_${Date.now().toString(36)}` : project.id;
  const list = saveProject(name, { ...project, id, snapshots });
  useProjectStore.setState((st) => ({ project: { ...st.project, id, name } }));
  return list;
}

export const ProjectsPopover: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const importProject = useProjectStore((s) => s.importProject);
  const importMidi = useProjectStore((s) => s.importMidi);

  const [open, setOpen] = useMenu();
  const ref = useDismiss<HTMLDivElement>(open, setOpen);
  const [saved, setSaved] = useState<SavedProject[]>(() => listSavedProjects());
  const [nameInput, setNameInput] = useState(project.name);
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);

  const toggle = () => {
    if (!open) {
      setSaved(listSavedProjects());
      setNameInput(project.name);
      setStatus(null);
    }
    setOpen((o) => !o);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const name = nameInput.trim();
    if (!name) return;
    try {
      setSaved(saveCurrentProject(name));
      setStatus({ text: tr('Saved "{0}" in this browser', name) });
    } catch {
      setStatus({ text: tr('Browser storage is full. Delete a saved project and try again.'), error: true });
    }
  };

  const handleShare = async () => {
    try {
      const url = await buildShareUrl(project);
      await navigator.clipboard.writeText(url);
      setStatus({ text: tr('Share link copied ({0} KB)', Math.round(url.length / 1024)) });
    } catch {
      setStatus({ text: tr('Could not copy the share link'), error: true });
    }
  };

  const handleOpenFolder = () => {
    pickFolder()
      // An empty pick is the dialog being cancelled
      .then((files) => (files.length ? readLiveFolder(files, chooseLiveSet) : null))
      .then((result) => {
        if (!result) return;
        if ('error' in result) return setStatus({ text: trMessage(result.error), error: true });
        if ('midi' in result) {
          importMidi(result.midi);
          setOpen(false);
        }
      })
      // The error can carry the folder's absolute path
      .catch(() => setStatus({ text: tr('Could not read the project folder'), error: true }));
  };

  return (
    <div ref={ref} className="relative">
      <button
        id="projects-toggle-btn"
        type="button"
        aria-expanded={open}
        onClick={toggle}
        title={tr('Save projects in this browser and copy a share link')}
        className={`flex items-center gap-1.5 px-1.5 min-[1500px]:px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
          open ? 'bg-white/10 text-amber-300 border-white/20' : 'studio-btn text-zinc-300 hover:text-white'
        }`}
      >
        <FolderOpen className="w-3.5 h-3.5" />
        <span className="hidden min-[1500px]:inline">{tr('Projects')}</span>
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-50 w-[320px] rounded-lg studio-module border border-transparent p-3.5 flex flex-col gap-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-zinc-100">{tr('Projects')}</span>
            <button
              type="button"
              aria-label={tr('Close projects')}
              onClick={() => setOpen(false)}
              className="p-0.5 rounded text-zinc-400 hover:text-white cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <form onSubmit={handleSave} className="flex items-center gap-1.5">
            <input
              id="project-name-input"
              type="text"
              aria-label={tr('Project name')}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={tr('Project name')}
              className="flex-1 studio-well border border-white/12 rounded px-2 py-1 text-[11px] text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-amber-400/70"
            />
            <button
              type="submit"
              disabled={!nameInput.trim()}
              className="flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 disabled:opacity-40 cursor-pointer"
            >
              <Save className="w-3 h-3" />
              {tr('Save')}
            </button>
          </form>

          <button
            id="copy-share-link-btn"
            type="button"
            onClick={() => void handleShare()}
            className="studio-btn flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <Link2 className="w-3 h-3 text-amber-400" />
            {tr('Copy share link')}
          </button>
          <button
            type="button"
            onClick={handleOpenFolder}
            className="studio-btn flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded text-[11px] font-medium text-zinc-100 cursor-pointer"
          >
            <FolderInput className="w-3 h-3 text-amber-400" />
            {tr('Open Live project folder…')}
          </button>
          <LocalFilesNote className="text-[11px] text-zinc-400" />

          {status && (
            <div
              role="status"
              className={`px-2 py-1.5 rounded border text-[11px] ${
                status.error
                  ? 'bg-rose-500/15 border-rose-500/35 text-rose-200'
                  : 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              }`}
            >
              {status.text}
            </div>
          )}

          <div className="max-h-52 overflow-y-auto flex flex-col gap-1 pt-2 border-t border-transparent">
            {saved.length === 0 && <div className="text-[11px] text-zinc-500">{tr('No saved projects yet.')}</div>}
            {saved.map((entry) => (
              <div
                key={entry.name}
                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded studio-well border border-transparent"
              >
                <button
                  type="button"
                  onClick={() => {
                    importProject(entry.doc);
                    setOpen(false);
                  }}
                  title={tr('Open "{0}"', entry.name)}
                  className="min-w-0 text-left cursor-pointer"
                >
                  <div className="text-[11px] text-zinc-100 truncate hover:text-amber-300">{entry.name}</div>
                  <div className="text-[11px] text-zinc-500">{new Date(entry.savedAt).toLocaleString()}</div>
                </button>
                <button
                  type="button"
                  aria-label={tr('Delete {0}', entry.name)}
                  onClick={async () => {
                    // await: the desktop app's confirm() returns a promise
                    if (!(await confirm(tr('Delete "{0}" from this browser?', entry.name)))) return;
                    setSaved(deleteSavedProject(entry.name));
                    freeSamplesOf(entry.doc);
                  }}
                  className="p-1 rounded text-zinc-500 hover:text-rose-400 cursor-pointer shrink-0"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
