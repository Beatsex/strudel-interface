import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { useProjectStore } from './store/useProjectStore';
import { startLocalSamples } from './store/localSamples';
import { useViewStore } from './store/useViewStore';
import { decodeShareCode, readAutosave, readShareCodeFromUrl, writeAutosave } from './store/persistence';
import { confirmCode } from './platform/confirmCode';
import { installWebMidiBridge } from './platform/webMidiBridge';
import { installSoundCache } from './platform/soundCache';
import { restoreTheme } from './theme';
import './index.css';
import { restoreLanguage, tr } from './i18n';

restoreTheme();
installSoundCache(); // before anything asks for a sample

// Restore the last session, then let a share link (if any) override it.
const autosaved = readAutosave();
if (autosaved) {
  try {
    useProjectStore.getState().importProject(autosaved);
  } catch {
    // Too damaged to load: open it as it is, so the crash happens while drawing and ErrorScreen can offer it
    useProjectStore.setState({ project: autosaved });
  }
}
startLocalSamples();

const languageReady = restoreLanguage();

const shareCode = readShareCodeFromUrl();
if (shareCode) {
  // After the language, so the questions below are asked in it
  void Promise.all([decodeShareCode(shareCode), languageReady]).then(async ([doc]) => {
    if (!doc) alert(tr('This share link is broken or not a Strudel Interface song.'));
    else if (await confirmCode(doc)) useProjectStore.getState().importProject(doc);
    history.replaceState(null, '', window.location.pathname + window.location.search);
  });
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
useProjectStore.subscribe((state, prev) => {
  if (state.project === prev.project && state.snapshots === prev.snapshots) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(() => {
    const { project, snapshots } = useProjectStore.getState();
    // In one entry, so the snapshots can never end up with another project. Without room for all, the project comes first.
    const autosaveFailed = writeAutosave({ ...project, snapshots }) ? null : writeAutosave(project) ? 'snapshots' : 'project';
    useViewStore.setState({ autosaveFailed });
  }, 500);
});

installWebMidiBridge();

void languageReady.then(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorScreen>
        <App />
      </ErrorScreen>
    </React.StrictMode>,
  ),
);
