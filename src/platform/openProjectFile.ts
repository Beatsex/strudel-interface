import { parseMidi, type MidiSong } from '../compiler/importMidi';
import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import { openFiles } from './openFile';

export type ReadProjectResult = { doc: ProjectDocument } | { midi: MidiSong } | { error: string };

/** Lets the user pick a `.strudel-interface.json` or MIDI file. Resolves null when the dialog is cancelled. */
export async function openProjectFile(): Promise<ReadProjectResult | null> {
  const [file] = await openFiles({
    accept: '.json,application/json,.mid,.midi,audio/midi',
    filters: [{ name: 'Strudel Interface project or MIDI file', extensions: ['json', 'mid', 'midi'] }],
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
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { error: 'Could not parse JSON file' };
  }
  return isValidProjectDocument(parsed) ? { doc: parsed } : { error: 'Invalid Strudel Interface JSON file' };
}
