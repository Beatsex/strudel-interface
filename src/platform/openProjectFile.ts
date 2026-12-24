import { parseLiveSet } from '../compiler/importLiveSet';
import { parseMidi, type MidiSong } from '../compiler/importMidi';
import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import { openFiles } from './openFile';

export type ReadProjectResult = { doc: ProjectDocument } | { midi: MidiSong } | { error: string };

/** Lets the user pick a `.strudel-interface.json` MIDI file or Ableton Live Set. Resolves null when the dialog is cancelled. */
export async function openProjectFile(): Promise<ReadProjectResult | null> {
  const [file] = await openFiles({
    accept: '.json,application/json,.mid,.midi,audio/midi,.als',
    filters: [{ name: 'Strudel Interface project, MIDI file or Live Set', extensions: ['json', 'mid', 'midi', 'als'] }],
  });
  return file ? readProjectFile(file) : null;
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
  if (/\.als$/i.test(file.name)) {
    try {
      const midi = await parseLiveSet(new Uint8Array(await file.arrayBuffer()));
      return midi.parts.length ? { midi } : { error: 'This Live Set has no MIDI clips with notes' };
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Not an Ableton Live Set' };
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { error: 'Could not parse JSON file' };
  }
  return isValidProjectDocument(parsed) ? { doc: parsed } : { error: 'Invalid Strudel Interface JSON file' };
}
