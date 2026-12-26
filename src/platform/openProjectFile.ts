import { liveSetsIn, type LiveFolder } from '../compiler/liveFiles';
import { parseLiveSet } from '../compiler/importLiveSet';
import { parseMidi, type MidiSong } from '../compiler/importMidi';
import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import { openFiles } from './openFile';
import type { PickedFile } from './readFolder';

export type ReadProjectResult = { doc: ProjectDocument } | { midi: MidiSong; setPath?: string } | { error: string };

/** Lets the user pick a `.strudel-interface.json` MIDI file or Ableton Live Set. Resolves null when the dialog is cancelled. */
export async function openProjectFile(): Promise<ReadProjectResult | null> {
  const [file] = await openFiles({
    accept: '.json,application/json,.mid,.midi,audio/midi,.als',
    filters: [{ name: 'Strudel Interface project, MIDI file or Live Set', extensions: ['json', 'mid', 'midi', 'als'] }],
  });
  return file ? readProjectFile(file) : null;
}

async function readSet(blob: Blob, folder?: LiveFolder): Promise<ReadProjectResult> {
  try {
    const midi = await parseLiveSet(new Uint8Array(await blob.arrayBuffer()), folder);
    return midi.parts.length ? { midi } : { error: 'This Live Set has no MIDI clips with notes' };
  } catch (err) {
    return { error: err instanceof Error ? err.message : 'Not an Ableton Live Set' };
  }
}

/** How long the file plays, or undefined when this browser cannot: tried by decoding it, as browsers differ (AIFF). */
async function seconds(file: Blob): Promise<number | undefined> {
  if (typeof OfflineAudioContext === 'undefined') return 0;
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(await file.arrayBuffer()).then((audio) => audio.duration, () => undefined);
}

/** Reads the audio of the samples the song plays. What cannot be read is named and keeps its stand-in sound. */
async function loadSamples(song: MidiSong, files: PickedFile[]): Promise<void> {
  const broken: string[] = [];
  for (const sample of song.samples ?? []) {
    const blob = await files.find((f) => f.path === sample.path)?.read().catch(() => undefined);
    const length = blob && (await seconds(blob));
    if (length !== undefined) Object.assign(sample, { file: blob, seconds: length });
    else if (!broken.includes(sample.fileName)) broken.push(sample.fileName);
  }
  if (broken.length) song.lost = [`Sound files this browser cannot play. Convert them to WAV, then import again: ${broken.join(', ')}`, ...(song.lost ?? [])];
}

export type ChooseSet = (sets: string[]) => Promise<string | null>;

/** Finds the Set (asking via `choose` when there are several) and reads it with the folder. Null when the choice was cancelled. */
export async function readLiveFolder(files: PickedFile[], choose: ChooseSet): Promise<ReadProjectResult | null> {
  const sets = liveSetsIn(files.map((f) => f.path));
  if (!sets.length) return { error: 'This folder holds no Live Set (.als)' };
  const setPath = sets.length === 1 ? sets[0] : await choose(sets);
  if (setPath === null) return null;
  const set = files.find((f) => f.path === setPath)!;
  const result = await readSet(await set.read(), { setPath, files: files.map(({ path, size }) => ({ path, size })) });
  if ('midi' in result) await loadSamples(result.midi, files);
  return 'midi' in result ? { ...result, setPath } : result;
}

export async function readProjectFile(file: File): Promise<ReadProjectResult> {
  if (/\.midi?$/i.test(file.name)) {
    try {
      const midi = parseMidi(new Uint8Array(await file.arrayBuffer()));
      return midi.parts.length ? { midi } : { error: 'This MIDI file has no notes' };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Could not read the MIDI file' };
    }
  }
  if (/\.als$/i.test(file.name)) return readSet(file);
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { error: 'Could not parse JSON file' };
  }
  return isValidProjectDocument(parsed) ? { doc: parsed } : { error: 'Invalid Strudel Interface JSON file' };
}
