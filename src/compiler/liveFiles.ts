/** A file in the chosen folder. `path` is relative to the chosen folder, `/`-separated, no leading slash. */
export interface FolderFile { path: string; size: number }
/** What the Set says about one sound file. Never the absolute path. */
export interface SampleRef { relativePath?: string; name: string; size?: number }
export interface LiveFolder { setPath: string; files: FolderFile[] }

const nfc = (s: string) => s.normalize('NFC');
const last = (path: string) => path.slice(path.lastIndexOf('/') + 1);
const bySortedPath = (a: FolderFile, b: FolderFile) => a.path.localeCompare(b.path);

/** The Live Sets among these paths, at any depth; Live's own Backup folders do not count. */
export function liveSetsIn(paths: string[]): string[] {
  return paths.filter((p) => /\.als$/i.test(p) && !p.split('/').slice(0, -1).includes('Backup')).sort((a, b) => a.localeCompare(b));
}

/** The file a Set's reference means: its relative path from the Set's own folder first, then name and size. */
export function matchSample(ref: SampleRef, folder: LiveFolder): FolderFile | undefined {
  if (ref.relativePath !== undefined) {
    const parts = folder.setPath.split('/').slice(0, -1);
    for (const seg of ref.relativePath.split('/')) {
      if (seg === '..') parts.pop();
      else if (seg !== '.' && seg !== '') parts.push(seg);
    }
    const wanted = nfc(parts.join('/'));
    const exact = folder.files.find((f) => nfc(f.path) === wanted);
    if (exact) return exact;
  }
  const name = nfc(ref.name).toLowerCase();
  const named = folder.files.filter((f) => nfc(last(f.path)).toLowerCase() === name).sort(bySortedPath);
  if (ref.size === undefined) return named.length === 1 ? named[0] : undefined;
  return named.find((f) => f.size === ref.size);
}

/** Up to ten names, joined, and how many more there are. */
export function namesList(names: string[]): { names: string; more: number } {
  return { names: names.slice(0, 10).join(', '), more: Math.max(0, names.length - 10) };
}
