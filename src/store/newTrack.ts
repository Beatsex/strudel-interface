import { TRACK_COLORS, type PatchEdge, type PatchNode, type ProjectDocument, type Track } from '../types/project';

export type NewTrackKind = 'synth' | 'drums' | 'code';

/**
 * A new Track as the app adds it: a starter Patch for its kind, the next colour and orbit, and one
 * Clip over the loop window. Pure; the caller adds it to the Project.
 */
export function createTrack(project: ProjectDocument, kind: NewTrackKind, makeId: (prefix: string) => string): Track {
  const nextIndex = project.tracks.length;
  const color = TRACK_COLORS[nextIndex % TRACK_COLORS.length];
  const maxOrbit = project.tracks.reduce((acc, t) => Math.max(acc, t.orbit), 0);
  const trackId = makeId('trk');
  const srcId = makeId('n_src');
  const fxId = makeId('n_fx');
  const outId = makeId('n_out');

  let nodes: PatchNode[];
  let edges: PatchEdge[];
  let name: string;

  if (kind === 'drums') {
    name = `Drums ${nextIndex + 1}`;
    nodes = [
      {
        id: srcId,
        type: 'drumPattern',
        label: 'Drum Pattern',
        position: { x: 60, y: 110 },
        params: { pattern: 'bd [~ bd] sd hh', bank: 'RolandTR808' },
      },
      {
        id: outId,
        type: 'trackOut',
        label: 'Track Out',
        position: { x: 420, y: 130 },
        params: {},
      },
    ];
    edges = [{ id: makeId('e'), source: srcId, target: outId }];
  } else if (kind === 'code') {
    name = `Code ${nextIndex + 1}`;
    nodes = [
      {
        id: srcId,
        type: 'rawCode',
        label: 'Raw Strudel',
        position: { x: 60, y: 100 },
        params: { code: 'note("c4 eb4 g4 bb4").s("triangle").fast(2)' },
      },
      {
        id: outId,
        type: 'trackOut',
        label: 'Track Out',
        position: { x: 460, y: 130 },
        params: {},
      },
    ];
    edges = [{ id: makeId('e'), source: srcId, target: outId }];
  } else {
    name = `Synth ${nextIndex + 1}`;
    nodes = [
      {
        id: srcId,
        type: 'notePattern',
        label: 'Note Pattern',
        position: { x: 50, y: 110 },
        params: { pattern: 'c3 eb3 g3 bb3', synth: 'sawtooth' },
      },
      {
        id: fxId,
        type: 'filter',
        label: 'Lowpass',
        position: { x: 340, y: 100 },
        params: { filterType: 'lpf', cutoff: 1400, resonance: 2.5, envDepth: 0 },
      },
      {
        id: outId,
        type: 'trackOut',
        label: 'Track Out',
        position: { x: 630, y: 130 },
        params: {},
      },
    ];
    edges = [
      { id: makeId('e'), source: srcId, target: fxId },
      { id: makeId('e'), source: fxId, target: outId },
    ];
  }

  const newTrack: Track = {
    id: trackId,
    name,
    color,
    orbit: maxOrbit + 1,
    mixer: { gain: 0.75, pan: 0.5, muted: false, solo: false },
    nodes,
    edges,
    clips: [
      {
        id: makeId('clip'),
        name: 'Clip 1',
        startBar: project.loopStart,
        lengthBars: Math.min(4, project.loopEnd - project.loopStart),
        mode: 'track',
        patternOverride: '',
        rawCode: '',
      },
    ],
  };

  return newTrack;
}
