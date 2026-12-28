import { compileProject } from '../compiler/compileProject';
import { midiFile, notesOf } from '../compiler/exportMidi';
import { barQuarters, timeSignature } from '../compiler/timeSignature';
import { liveParams } from '../engine/liveParams';
import { strudelEngine } from '../engine/strudelEngine';
import { saveFile } from '../platform/saveFile';
import { storeZip } from '../platform/zip';
import type { ProjectDocument } from '../types/project';

export const fileSlug = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'strudel-interface';

/**
 * The Project with only this Track sounding, whatever mute and solo say. The others keep their place, which
 * gives each its orbit, but lose their Clips, except those that duck: they stay at gain 0, so that the Track
 * is still ducked.
 */
export function onlyTrack(project: ProjectDocument, trackId: string): ProjectDocument {
  return {
    ...project,
    tracks: project.tracks.map((t) => {
      const mixer = { ...t.mixer, muted: false, solo: false };
      if (t.id === trackId) return { ...t, mixer };
      const ducks = t.nodes.some((n) => n.type === 'duck' && !n.bypassed);
      return { ...t, mixer: { ...mixer, gain: 0 }, clips: ducks ? t.clips : [] };
    }),
  };
}

/** One file per Track, numbered in the order of the Arrangement, so that equal names stay apart. */
export const stemName = (project: ProjectDocument, index: number) =>
  // Without what a file system rejects in a name
  `${String(index + 1).padStart(2, '0')} ${project.tracks[index].name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').trim() || 'Track'}.wav`;

/** Saves a ZIP with each Track of the loop range rendered on its own. */
export async function exportStems(project: ProjectDocument): Promise<void> {
  const files: { name: string; data: Uint8Array }[] = [];
  const ran = await strudelEngine.offline(async ({ render }) => {
    for (const [index, track] of project.tracks.entries()) {
      const solo = onlyTrack(project, track.id);
      const compiled = compileProject(solo);
      liveParams.syncFromProject(solo);
      const blob = await render(compiled.runtimeCode, project.bpm, project.beatsPerCycle, compiled.loopLength);
      files.push({ name: stemName(project, index), data: new Uint8Array(await blob.arrayBuffer()) });
    }
  });
  liveParams.syncFromProject(project);
  if (!ran) return;
  await saveFile(new Blob(storeZip(files) as BlobPart[], { type: 'application/zip' }), `${fileSlug(project.name)}-stems.zip`, [{ name: 'ZIP archive', extensions: ['zip'] }]);
}

/** Saves the notes and drum hits of the loop range as a MIDI file, one MIDI track per Track. Returns how many sample hits have no note. */
export async function exportMidi(project: ProjectDocument): Promise<number> {
  const parts: Parameters<typeof midiFile>[0]['parts'] = [];
  let skipped = 0;
  const ran = await strudelEngine.offline(async ({ pattern }) => {
    for (const track of project.tracks) {
      const solo = onlyTrack(project, track.id);
      // Only this Track, so that its events are the only ones there are
      const compiled = compileProject({ ...solo, tracks: solo.tracks.filter((t) => t.id === track.id) });
      liveParams.syncFromProject(solo);
      const haps = (await pattern(compiled.runtimeCode)).queryArc(0, compiled.loopLength);
      const found = notesOf(haps, barQuarters(project.beatsPerCycle));
      skipped += found.skipped;
      parts.push({ name: track.name, notes: found.notes });
    }
  });
  liveParams.syncFromProject(project);
  if (!ran) return 0;
  const { beats, unit } = timeSignature(project);
  const bytes = midiFile({ bpm: project.bpm, beats, beatUnit: unit, parts });
  await saveFile(new Blob([bytes as BlobPart], { type: 'audio/midi' }), `${fileSlug(project.name)}.mid`, [{ name: 'MIDI file', extensions: ['mid'] }]);
  return skipped;
}
