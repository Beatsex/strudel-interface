/** A file in the chosen folder. `path` is relative to the chosen folder, `/`-separated, no leading slash. */
export interface FolderFile { path: string; size: number }
/** What the Set says about one sound file. Never the absolute path. */
export interface SampleRef { relativePath?: string; name: string; size?: number }
export interface LiveFolder { setPath: string; files: FolderFile[] }

const nfc = (s: string) => s.normalize('NFC');
const bySortedPath = (a: FolderFile, b: FolderFile) => a.path.localeCompare(b.path);

/** The Live Sets among these paths, at any depth; Live's own Backup folders do not count. */
export function liveSetsIn(paths: string[]): string[] {
  return paths.filter((p) => /\.als$/i.test(p) && !p.split('/').slice(0, -1).includes('Backup')).sort((a, b) => a.localeCompare(b));
}

/** Matches a Set's references against the folder: the relative path from the Set's own folder first, then name and size. Indexes the folder once. */
export function sampleMatcher(folder: LiveFolder): (ref: SampleRef) => FolderFile | undefined {
  const exact = new Map<string, FolderFile>();
  const byName = new Map<string, FolderFile[]>();
  for (const f of folder.files) {
    const p = nfc(f.path);
    if (!exact.has(p)) exact.set(p, f);
    const n = p.slice(p.lastIndexOf('/') + 1).toLowerCase();
    const list = byName.get(n);
    if (list) list.push(f);
    else byName.set(n, [f]);
  }
  for (const list of byName.values()) list.sort(bySortedPath);
  const setDir = folder.setPath.split('/').slice(0, -1);
  return (ref) => {
    if (ref.relativePath !== undefined) {
      const parts = [...setDir];
      for (const seg of ref.relativePath.split('/')) {
        if (seg === '..') parts.pop();
        else if (seg !== '.' && seg !== '') parts.push(seg);
      }
      const hit = exact.get(nfc(parts.join('/')));
      if (hit) return hit;
    }
    const named = byName.get(nfc(ref.name).toLowerCase()) ?? [];
    if (ref.size === undefined) return named.length === 1 ? named[0] : undefined;
    return named.find((f) => f.size === ref.size);
  };
}

/** The file a Set's reference means. For many references use `sampleMatcher`. */
export const matchSample = (ref: SampleRef, folder: LiveFolder): FolderFile | undefined => sampleMatcher(folder)(ref);

/** Up to ten names, joined, and how many more there are. */
export function namesList(names: string[]): { names: string; more: number } {
  return { names: names.slice(0, 10).join(', '), more: Math.max(0, names.length - 10) };
}
