import { create } from 'zustand';
import { strudelEngine } from '../engine/strudelEngine';
import type { CustomSampleSource, ProjectDocument } from '../types/project';
import { historyProjects } from './history';
import { listSavedProjects } from './persistence';
import { makeId, useProjectStore } from './useProjectStore';

/**
 * Audio files a person added from their computer. The files live in IndexedDB under the sample's id;
 * projects only hold that id, so saves of the same project share one file.
 */
const DB = 'patchcycle.samples';
const STORE = 'files';
const LOCK = DB;

type FileSample = Extract<CustomSampleSource, { kind: 'file' }>;

/** Ids of the open project's samples whose audio is not in this browser. */
export const useMissingSamples = create<{ ids: string[] }>(() => ({ ids: [] }));

/** Files opened in this tab. Also keeps those playing that could not be stored. */
const urls = new Map<string, string>();

const fileSamples = (doc: ProjectDocument) =>
  (doc.customSamples ?? []).filter((s): s is FileSample => s?.kind === 'file');

async function withStore<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = action(tx.objectStore(STORE));
      // Not request.onsuccess: a full disk can still abort the transaction after it
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function urlOf(id: string): Promise<string | undefined> {
  if (!urls.has(id)) {
    const file = await withStore<Blob | undefined>('readonly', (store) => store.get(id)).catch(() => undefined);
    // Checked again: a second call may have been faster
    if (file && !urls.has(id)) urls.set(id, URL.createObjectURL(file));
  }
  return urls.get(id);
}

/** Hands the open project's files to the engine and notes which are missing. */
function sync(): void {
  const { customSamples } = useProjectStore.getState().project;
  const load = async () => {
    const sounds: Record<string, string> = {};
    const ids: string[] = [];
    for (const sample of fileSamples(useProjectStore.getState().project)) {
      const url = await urlOf(sample.id);
      if (url) sounds[sample.name] = url;
      else ids.push(sample.id);
    }
    if (useProjectStore.getState().project.customSamples === customSamples) useMissingSamples.setState({ ids });
    return sounds;
  };
  strudelEngine.setLocalSounds(load());
}

/** Adds `file` to the open project, or gives the missing sample `lostId` its audio back. Resolves false if it could not be stored. */
export async function addLocalSample(name: string, file: File, lostId?: string): Promise<boolean> {
  const id = lostId ?? makeId('smp');
  urls.set(id, URL.createObjectURL(file));
  const stored = await withStore('readwrite', (store) => store.put(file, id)).then(
    () => true,
    (err) => {
      console.warn(`[samples] could not store "${file.name}"`, err);
      return false;
    },
  );
  if (lostId) sync();
  else useProjectStore.getState().addCustomSample({ id, kind: 'file', name, fileName: file.name });
  return stored;
}

/**
 * Deletes the files among `ids` that neither the open project, a saved one, one in the undo history nor `restored` uses. While another
 * tab is open nothing is deleted, because its unsaved project may use them; the next start does it then.
 */
async function free(ids: string[], restored: ProjectDocument[] = []): Promise<void> {
  const tabs = (await navigator.locks?.query())?.held?.filter((lock) => lock.name === LOCK).length;
  if (tabs !== 1) return;
  const docs = [useProjectStore.getState().project, ...listSavedProjects().map((entry) => entry.doc), ...historyProjects(), ...restored];
  const used = new Set(docs.flatMap(fileSamples).map((s) => s.id));
  for (const id of ids.filter((i) => !used.has(i))) {
    const url = urls.get(id);
    if (url) URL.revokeObjectURL(url);
    urls.delete(id);
    await withStore('readwrite', (store) => store.delete(id));
  }
}

const warn = (err: unknown) => console.warn('[samples] could not free storage', err);

export function removeSample(id: string): void {
  useProjectStore.getState().removeCustomSample(id);
  void free([id]).catch(warn);
}

/** Call after deleting a saved project. What undo can still bring back stays until the next start. */
export function freeSamplesOf(doc: ProjectDocument): void {
  void free(fileSamples(doc).map((s) => s.id)).catch(warn);
}

/** Loads the open project's files now and whenever its samples change; call once, after restoring the autosave. */
export function startLocalSamples(): void {
  useProjectStore.subscribe((state, prev) => {
    if (state.project.customSamples !== prev.project.customSamples) sync();
  });
  sync();

  // Every open tab holds the lock, so that free() can count them
  const { project: restored } = useProjectStore.getState();
  void navigator.locks?.request(LOCK, { mode: 'shared' }, () => {
    // A project replaced without saving left its files behind for undo. A share link may replace `restored` right now.
    withStore('readonly', (store) => store.getAllKeys())
      .then((keys) => free(keys.map(String), [restored]))
      .catch(warn);
    return new Promise(() => {});
  });
}
