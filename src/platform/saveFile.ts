export interface SaveFilter {
  name: string;
  extensions: string[];
}

export type SaveResult = 'saved' | 'cancelled';

/** True when running inside the Tauri desktop shell rather than a plain browser tab. */
export function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function browserDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * Saves `blob` as `fileName`. In the desktop app this opens the OS Save dialog and writes to the
 * chosen path; in a browser it falls back to a normal download. Resolves 'cancelled' if the user
 * dismisses the dialog.
 */
export async function saveFile(blob: Blob, fileName: string, filters?: SaveFilter[]): Promise<SaveResult> {
  if (!isTauri()) {
    browserDownload(blob, fileName);
    return 'saved';
  }
  const [{ save }, { writeFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);
  const path = await save({ defaultPath: fileName, filters });
  if (!path) return 'cancelled';
  await writeFile(path, new Uint8Array(await blob.arrayBuffer()));
  return 'saved';
}
