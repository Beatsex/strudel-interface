import { isTauri, type SaveFilter } from './saveFile';

export interface OpenOptions {
  filters?: SaveFilter[];
  multiple?: boolean;
  /** Passed to the browser's file input as `accept`; the desktop dialog uses `filters`. */
  accept?: string;
}

const MIME_BY_EXT: Record<string, string> = {
  json: 'application/json',
  wav: 'audio/wav',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  flac: 'audio/flac',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  aif: 'audio/aiff',
  aiff: 'audio/aiff',
  webm: 'audio/webm',
};

function browserPick({ accept, multiple }: OpenOptions): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    if (accept) input.accept = accept;
    input.multiple = !!multiple;
    input.style.display = 'none';
    // Some browsers (Safari) ignore inputs that are not in the document
    document.body.appendChild(input);
    const done = (files: File[]) => {
      input.remove();
      resolve(files);
    };
    input.addEventListener('change', () => done(Array.from(input.files ?? [])));
    input.addEventListener('cancel', () => done([]));
    input.click();
  });
}

/**
 * Lets the user pick files. In the desktop app this opens the OS Open dialog and reads the chosen
 * paths; in a browser it uses a file input. Resolves to an empty list when the dialog is cancelled.
 */
export async function openFiles(options: OpenOptions = {}): Promise<File[]> {
  if (!isTauri()) return browserPick(options);
  const [{ open }, { readFile }] = await Promise.all([
    import('@tauri-apps/plugin-dialog'),
    import('@tauri-apps/plugin-fs'),
  ]);
  const picked = await open({ multiple: !!options.multiple, directory: false, filters: options.filters });
  const paths = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
  return Promise.all(
    paths.map(async (path) => {
      const name = path.split(/[\\/]/).pop() ?? path;
      const ext = name.split('.').pop()?.toLowerCase() ?? '';
      return new File([await readFile(path)], name, { type: MIME_BY_EXT[ext] ?? '' });
    }),
  );
}
