import type { FolderFile } from '../compiler/liveFiles';
import { isTauri } from './saveFile';

/** A file of the chosen folder, read only when needed. */
export interface PickedFile extends FolderFile { read: () => Promise<Blob> }

const bySortedPath = (a: PickedFile, b: PickedFile) => a.path.localeCompare(b.path);

const entryFile = (e: FileSystemFileEntry) => new Promise<File>((ok, fail) => e.file(ok, fail));
const readBatch = (r: FileSystemDirectoryReader) => new Promise<FileSystemEntry[]>((ok, fail) => r.readEntries(ok, fail));

async function walk(entry: FileSystemEntry): Promise<PickedFile[]> {
  if (entry.isFile) {
    const file = await entryFile(entry as FileSystemFileEntry);
    return [{ path: entry.fullPath.replace(/^\//, '').normalize('NFC'), size: file.size, read: async () => file }];
  }
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const children: FileSystemEntry[] = [];
  // readEntries returns at most one batch at a time; an empty batch ends the folder
  for (let batch = await readBatch(reader); batch.length; batch = await readBatch(reader)) children.push(...batch);
  return (await Promise.all(children.map(walk))).flat().sort(bySortedPath);
}

/** Call synchronously inside the drop handler: browsers drop the entries once it returns. Null when nothing dropped is a folder. */
export function foldersFromDrop(data: DataTransfer): Array<Promise<PickedFile[]>> | null {
  const entries = Array.from(data.items ?? [])
    .map((item) => item.webkitGetAsEntry?.())
    .filter((e): e is FileSystemEntry => !!e?.isDirectory);
  return entries.length ? entries.map(walk) : null;
}

function browserPickFolder(): Promise<PickedFile[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.setAttribute('webkitdirectory', '');
    input.style.display = 'none';
    document.body.appendChild(input);
    const done = (files: File[]) => {
      input.remove();
      resolve(files.map((f) => ({ path: f.webkitRelativePath.normalize('NFC'), size: f.size, read: async () => f })).sort(bySortedPath));
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => done([]));
    input.click();
  });
}

async function tauriPickFolder(): Promise<PickedFile[]> {
  const [{ open }, { readDir, stat, readFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);
  const root = await open({ directory: true, recursive: true });
  if (typeof root !== 'string') return [];
  const sep = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  const base = root.replace(/[\\/]+$/, '');
  const top = base.split(/[\\/]/).pop() ?? '';
  const all = async (abs: string, rel: string): Promise<PickedFile[]> => {
    const entries = await readDir(abs);
    const out: PickedFile[] = [];
    // Folders one after the other, files 64 at a time: a big folder must not open thousands of reads at once
    const files = entries.filter((e) => e.isFile);
    for (let i = 0; i < files.length; i += 64) {
      out.push(...await Promise.all(files.slice(i, i + 64).map(async (e): Promise<PickedFile> => {
        const childAbs = abs + sep + e.name;
        return { path: `${rel}/${e.name.normalize('NFC')}`, size: (await stat(childAbs)).size, read: async () => new Blob([await readFile(childAbs) as BlobPart]) };
      })));
    }
    for (const e of entries) if (e.isDirectory) out.push(...await all(abs + sep + e.name, `${rel}/${e.name.normalize('NFC')}`));
    return out;
  };
  return (await all(base, top.normalize('NFC'))).sort(bySortedPath);
}

/** Folder input in the browser, folder dialog in the desktop app. Empty list when cancelled. */
export function pickFolder(): Promise<PickedFile[]> {
  return isTauri() ? tauriPickFolder() : browserPickFolder();
}
