import type { ProjectDocument } from '../types/project';
import { LIBRARY_PRESETS } from './presetLibrary';

export const PRESET_PROJECTS: ProjectDocument[] = [
  {
    id: 'midnight-electro',
    name: 'Midnight Electro',
    bpm: 124,
    beatsPerCycle: 4,
    totalBars: 16,
    loopStart: 0,
    loopEnd: 8,
    loopEnabled: true,
    tracks: [
      {
        id: 'trk_drums',
        name: 'Drums',
        color: '#22d3ee',
        orbit: 1,
        mixer: { gain: 0.35, pan: 0.5, muted: false, solo: false },
        nodes: [
          {
            id: 'n_d_kick',
            type: 'drumPattern',
            label: 'Kick & Snare',
            position: { x: 40, y: 40 },
            params: { pattern: 'sbd*4, [~ sd]*2', bank: 'OberheimDMX' },
          },
          {
            id: 'n_d_hats',
            type: 'drumPattern',
            label: 'Hi-Hats',
            position: { x: 40, y: 230 },
            params: { pattern: '[~ hh]*4, <~ ~ ~ [~ ~ ~ oh]>, ~ ~ ~ hh ~ ~ hh ~ ~ hh ~ ~ ~ hh ~ hh', bank: 'OberheimDMX' },
          },
          {
            id: 'n_d_stack',
            type: 'stack',
            label: 'Drum Bus',
            position: { x: 320, y: 130 },
            params: {},
          },
          {
            id: 'n_d_drive',
            type: 'drive',
            label: 'Punch Drive',
            position: { x: 590, y: 120 },
            params: { distort: 0.15, crush: 0, phaser: 0 },
          },
          {
            id: 'n_d_out',
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 860, y: 145 },
            params: {},
          },
        ],
        edges: [
          { id: 'e_d1', source: 'n_d_kick', target: 'n_d_stack' },
          { id: 'e_d2', source: 'n_d_hats', target: 'n_d_stack' },
          { id: 'e_d3', source: 'n_d_stack', target: 'n_d_drive' },
          { id: 'e_d4', source: 'n_d_drive', target: 'n_d_out' },
        ],
        clips: [
          {
            id: 'c_d1',
            name: 'Four-on-Floor',
            startBar: 0,
            lengthBars: 4,
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
          {
            id: 'c_d2',
            name: 'Breakbeat Fill',
            startBar: 4,
            lengthBars: 4,
            mode: 'pattern',
            patternOverride: '<[sbd ~ ~ sbd sd ~ ~ sbd ~ sbd ~ ~ sd ~ ~ ~] [sbd ~ ~ sbd sd ~ ~ sbd ~ sbd ~ ~ sd ~ sd [sd sd]]>, hh*8',
            rawCode: '',
          },
        ],
      },
      {
        id: 'trk_bass',
        name: 'Acid Bass',
        color: '#f472b6',
        orbit: 2,
        mixer: { gain: 0.95, pan: 0.5, muted: false, solo: false },
        nodes: [
          {
            id: 'n_b_notes',
            type: 'notePattern',
            label: 'Bassline',
            position: { x: 40, y: 110 },
            params: { pattern: '<[c2 ~ c2 c3 ~ c2 eb2 ~ c2 ~ bb1 c2 ~ g1 bb1 b1] [c2 ~ c2 c3 ~ c2 g2 ~ ab1 ~ ab1 ab2 ~ g1 bb1 b1]>', synth: 'sawtooth' },
          },
          {
            id: 'n_b_flt',
            type: 'filter',
            label: 'Acid Filter',
            position: { x: 320, y: 95 },
            params: { filterType: 'lpf', cutoff: 620, resonance: 9, envDepth: 3.5, ftype: '24db' },
          },
          {
            id: 'n_b_env',
            type: 'envelope',
            label: 'Tight Env',
            position: { x: 580, y: 95 },
            params: { attack: 0.005, decay: 0.16, sustain: 0.25, release: 0.08 },
          },
          {
            id: 'n_b_out',
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 840, y: 130 },
            params: {},
          },
        ],
        edges: [
          { id: 'e_b1', source: 'n_b_notes', target: 'n_b_flt' },
          { id: 'e_b2', source: 'n_b_flt', target: 'n_b_env' },
          { id: 'e_b3', source: 'n_b_env', target: 'n_b_out' },
        ],
        clips: [
          {
            id: 'c_b1',
            name: 'C Minor Riff',
            startBar: 0,
            lengthBars: 4,
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
          {
            id: 'c_b2',
            name: 'F Minor Shift',
            startBar: 4,
            lengthBars: 4,
            mode: 'pattern',
            patternOverride: '<[f1 ~ f1 f2 ~ f1 ab1 ~ f1 ~ eb2 f2 ~ c2 ab1 f1] [g1 ~ g1 g2 ~ g1 bb1 ~ g1 ~ f2 g2 ~ d2 bb1 b1]>',
            rawCode: '',
          },
        ],
      },
      {
        id: 'trk_arp',
        name: 'Pluck Arp',
        color: '#fb923c',
        orbit: 3,
        mixer: { gain: 0.9, pan: 0.62, muted: false, solo: false },
        nodes: [
          {
            id: 'n_a_notes',
            type: 'notePattern',
            label: 'Arp Notes',
            position: { x: 30, y: 110 },
            params: { pattern: '<[c4 eb4 g4 bb4 d5 bb4 g4 eb4] [ab3 c4 eb4 g4 bb4 g4 eb4 c4]>', synth: 'triangle' },
          },
          {
            id: 'n_a_euc',
            type: 'euclid',
            label: 'Euclid 5/8',
            position: { x: 290, y: 110 },
            params: { pulses: 5, steps: 8, rotation: 1 },
          },
          {
            id: 'n_a_flt',
            type: 'filter',
            label: 'Warm LPF',
            position: { x: 520, y: 95 },
            params: { filterType: 'lpf', cutoff: 2400, resonance: 2, envDepth: 1.5 },
          },
          {
            id: 'n_a_dly',
            type: 'delay',
            label: 'Ping Delay',
            position: { x: 770, y: 95 },
            params: { amount: 0.42, delaySync: '1/8.', time: 0.375, feedback: 0.45 },
          },
          {
            id: 'n_a_out',
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 1020, y: 130 },
            params: {},
          },
        ],
        edges: [
          { id: 'e_a1', source: 'n_a_notes', target: 'n_a_euc' },
          { id: 'e_a2', source: 'n_a_euc', target: 'n_a_flt' },
          { id: 'e_a3', source: 'n_a_flt', target: 'n_a_dly' },
          { id: 'e_a4', source: 'n_a_dly', target: 'n_a_out' },
        ],
        clips: [
          {
            id: 'c_a1',
            name: 'Drop Arp',
            startBar: 2,
            lengthBars: 2,
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
          {
            id: 'c_a2',
            name: 'Arp Lift',
            startBar: 4,
            lengthBars: 4,
            mode: 'pattern',
            patternOverride: '<[f4 ab4 c5 eb5 g5 eb5 c5 ab4] [g4 bb4 d5 f5 a5 f5 d5 bb4]>',
            rawCode: '',
          },
        ],
      },
      {
        id: 'trk_pad',
        name: 'Atmos Pad',
        color: '#34d399',
        orbit: 4,
        mixer: { gain: 0.42, pan: 0.4, muted: false, solo: false },
        nodes: [
          {
            id: 'n_p_notes',
            type: 'notePattern',
            label: 'Chord Voicing',
            position: { x: 40, y: 100 },
            params: { pattern: '<[c3,eb3,g3,bb3] [ab2,c3,eb3,g3]>', synth: 'supersaw' },
          },
          {
            id: 'n_p_flt',
            type: 'filter',
            label: 'Soft LPF',
            position: { x: 320, y: 95 },
            params: { filterType: 'lpf', cutoff: 1100, resonance: 1.5, envDepth: 0 },
          },
          {
            id: 'n_p_rev',
            type: 'reverb',
            label: 'Hall Reverb',
            position: { x: 580, y: 105 },
            params: { amount: 0.55, size: 4 },
          },
          {
            id: 'n_p_out',
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 840, y: 130 },
            params: {},
          },
        ],
        edges: [
          { id: 'e_p1', source: 'n_p_notes', target: 'n_p_flt' },
          { id: 'e_p2', source: 'n_p_flt', target: 'n_p_rev' },
          { id: 'e_p3', source: 'n_p_rev', target: 'n_p_out' },
        ],
        clips: [
          {
            id: 'c_p1',
            name: 'Warm Swell',
            startBar: 0,
            lengthBars: 4,
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
          {
            id: 'c_p2',
            name: 'Raw Code Shimmer',
            startBar: 4,
            lengthBars: 4,
            mode: 'code',
            patternOverride: '',
            rawCode: 'note("<[f3,ab3,c4,eb4] [g3,bb3,d4,f4]>").s("supersaw").lpf(1400).room(0.6).attack(0.2)',
          },
        ],
      },
    ],
  },
  ...LIBRARY_PRESETS,
];

/** A blank project with no tracks; the id is fresh so saving never overwrites another project. */
export function emptyProject(): ProjectDocument {
  return {
    id: `prj_${Date.now().toString(36)}`,
    name: 'Untitled',
    bpm: 120,
    beatsPerCycle: 4,
    totalBars: 16,
    loopStart: 0,
    loopEnd: 8,
    loopEnabled: true,
    tracks: [],
  };
}

export function clonePreset(id: string): ProjectDocument {
  const found = PRESET_PROJECTS.find((p) => p.id === id) ?? PRESET_PROJECTS[0];
  return structuredClone(found);
}
