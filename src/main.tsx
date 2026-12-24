import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorScreen } from './components/ErrorScreen';
import { useProjectStore } from './store/useProjectStore';
import { startLocalSamples } from './store/localSamples';
import { useViewStore } from './store/useViewStore';
import { decodeShareCode, readAutosave, readShareCodeFromUrl, writeAutosave } from './store/persistence';
import { installWebMidiBridge } from './platform/webMidiBridge';
import { restoreTheme } from './theme';
import './index.css';
import { restoreLanguage, tr } from './i18n';

restoreTheme();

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

const shareCode = readShareCodeFromUrl();
if (shareCode) {
  void decodeShareCode(shareCode).then((doc) => {
    if (doc) useProjectStore.getState().importProject(doc);
    else alert(tr('This share link is broken or not a Strudel Interface song.'));
    history.replaceState(null, '', window.location.pathname + window.location.search);
  });
}

let autosaveTimer: ReturnType<typeof setTimeout> | undefined;
useProjectStore.subscribe((state, prev) => {
  if (state.project === prev.project) return;
  clearTimeout(autosaveTimer);
  autosaveTimer = setTimeout(
    () => useViewStore.setState({ autosaveFailed: !writeAutosave(useProjectStore.getState().project) }),
    500,
  );
});

installWebMidiBridge();

void restoreLanguage().then(() =>
  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
      <ErrorScreen>
        <App />
      </ErrorScreen>
    </React.StrictMode>,
  ),
);
