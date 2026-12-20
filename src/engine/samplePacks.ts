/** The sample manifests every session starts with, shared by the app and the offline renderer. */
export const DEFAULT_SAMPLE_PACKS = [
  'https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/strudel.json',
  'https://raw.githubusercontent.com/felixroos/dough-samples/main/tidal-drum-machines.json',
  // Single-cycle wavetables (`wt_digital`, `wt_vgame`); `wt_` sounds auto-loop
  'https://raw.githubusercontent.com/tidalcycles/uzu-wavetables/main/strudel.json',
];

export const DEFAULT_ALIAS_BANK =
  'https://raw.githubusercontent.com/todepond/samples/main/tidal-drum-machines-alias.json';
