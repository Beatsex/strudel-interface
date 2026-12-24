import React from 'react';
import { strudelEngine } from '../engine/strudelEngine';
import { tr } from '../i18n';
import { saveProjectFile } from '../platform/saveProjectFile';
import { writeAutosave } from '../store/persistence';
import { useProjectStore } from '../store/useProjectStore';
import { LocalFilesNote } from './LocalFilesNote';

const BUTTON = 'studio-btn px-3 py-1.5 rounded text-xs font-medium text-zinc-100 cursor-pointer';

async function startEmpty() {
  // await: the desktop app's confirm() returns a promise
  if (!(await confirm(tr('This replaces the current project. Download it first if you want to keep it. Continue?')))) return;
  useProjectStore.getState().newEmptyProject();
  writeAutosave(useProjectStore.getState().project);
  location.reload();
}

/** Replaces the interface when drawing it fails: React would otherwise leave an empty page. */
export class ErrorScreen extends React.Component<React.PropsWithChildren, { error: unknown; crashed: boolean; saveFailed: boolean }> {
  state = { error: null as unknown, crashed: false, saveFailed: false };

  static getDerivedStateFromError(error: unknown) {
    return { error, crashed: true };
  }

  componentDidCatch() {
    strudelEngine.stop();
  }

  download = () => {
    this.setState({ saveFailed: false });
    saveProjectFile(useProjectStore.getState().project).catch(() => this.setState({ saveFailed: true }));
  };

  render() {
    if (!this.state.crashed) return this.props.children;
    return (
      <main className="w-screen h-screen flex items-center justify-center p-6 bg-[var(--surface-0)] text-[var(--text-primary)]">
        <div role="alert" className="max-w-lg flex flex-col gap-4 text-sm">
          <h1 className="text-lg font-semibold">{tr('The interface has crashed')}</h1>
          <p>{tr('Your project is still here. Download it, then reload. If this screen comes back, start with an empty project.')}</p>
          <LocalFilesNote />
          <pre className="studio-well rounded px-3 py-2 text-xs whitespace-pre-wrap break-words max-h-40 overflow-y-auto">
            {String(this.state.error)}
          </pre>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={this.download}
              className="px-3 py-1.5 rounded text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-zinc-950 cursor-pointer"
            >
              {tr('Download project (JSON)')}
            </button>
            <button type="button" onClick={() => location.reload()} className={BUTTON}>
              {tr('Reload')}
            </button>
            <button type="button" onClick={() => void startEmpty()} className={BUTTON}>
              {tr('Start with an empty project')}
            </button>
          </div>
          {this.state.saveFailed && <p>{tr('Could not save project file')}</p>}
        </div>
      </main>
    );
  }
}
