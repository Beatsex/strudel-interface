import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import type { StoredProject } from './snapshots';

// Storage keys keep the app's former name; renaming them would lose saved projects.
const LIBRARY_KEY = 'patchcycle.projects';
const AUTOSAVE_KEY = 'patchcycle.autosave';
export const SHARE_PARAM = 'song';

export interface SavedProject {
  name: string;
  savedAt: number;
  doc: StoredProject;
}

/** Local audio files exist only in this browser, so links leave them out. */
function portable(doc: ProjectDocument): ProjectDocument {
  return { ...doc, customSamples: (doc.customSamples ?? []).filter((s) => s.kind === 'url') };
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function listSavedProjects(): SavedProject[] {
  const lib = readJson(LIBRARY_KEY);
  if (!Array.isArray(lib)) return [];
  return lib
    .filter((e): e is SavedProject => e && typeof e.name === 'string' && isValidProjectDocument(e.doc))
    .sort((a, b) => b.savedAt - a.savedAt);
}

/** Saves under `name`, replacing an entry with the same name. Throws if storage is full. */
export function saveProject(name: string, doc: StoredProject): SavedProject[] {
  const entry: SavedProject = { name, savedAt: Date.now(), doc: { ...doc, name } };
  const next = [entry, ...listSavedProjects().filter((e) => e.name !== name)];
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(next));
  return next;
}

export function deleteSavedProject(name: string): SavedProject[] {
  const next = listSavedProjects().filter((e) => e.name !== name);
  localStorage.setItem(LIBRARY_KEY, JSON.stringify(next));
  return next;
}

/** Returns false when the browser could not store the project (storage full or blocked). */
export function writeAutosave(doc: StoredProject): boolean {
  try {
    localStorage.setItem(AUTOSAVE_KEY, JSON.stringify(doc));
    return true;
  } catch {
    return false;
  }
}

export function readAutosave(): StoredProject | null {
  const doc = readJson(AUTOSAVE_KEY);
  return isValidProjectDocument(doc) ? doc : null;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(text: string): Uint8Array<ArrayBuffer> {
  const bin = atob(text.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function pipe(bytes: Uint8Array<ArrayBuffer>, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([bytes]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

/** Whole song as deflate-raw + base64url, small enough for a URL fragment. */
export async function encodeShareCode(doc: ProjectDocument): Promise<string> {
  const json = new TextEncoder().encode(JSON.stringify(portable(doc)));
  return toBase64Url(await pipe(json, new CompressionStream('deflate-raw')));
}

/** Returns null for anything that is not a valid Strudel Interface song (links are untrusted input). */
export async function decodeShareCode(code: string): Promise<ProjectDocument | null> {
  try {
    const json = await pipe(fromBase64Url(code), new DecompressionStream('deflate-raw'));
    const doc: unknown = JSON.parse(new TextDecoder().decode(json));
    return isValidProjectDocument(doc) ? doc : null;
  } catch {
    return null;
  }
}

export async function buildShareUrl(doc: ProjectDocument): Promise<string> {
  const url = new URL(window.location.href);
  url.hash = `${SHARE_PARAM}=${await encodeShareCode(doc)}`;
  return url.toString();
}

/** Reads `#song=...` from the current URL, if present. */
export function readShareCodeFromUrl(): string | null {
  return new URLSearchParams(window.location.hash.slice(1)).get(SHARE_PARAM);
}
