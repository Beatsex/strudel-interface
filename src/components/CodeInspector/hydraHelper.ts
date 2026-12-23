/** Complete Hydra sketches to start from. `H("…")` steps through a pattern in time with the music. */
export const HYDRA_SKETCHES: Array<{ label: string; code: string }> = [
  { label: 'Kaleidoscope', code: 'osc(10, 0.1, 1.2)\n  .kaleid(5)\n  .rotate(0, 0.1)\n  .out()' },
  { label: 'Liquid', code: 'noise(3, 0.2)\n  .modulate(noise(2, 0.1), 0.4)\n  .color(0.2, 0.6, 1)\n  .contrast(1.6)\n  .out()' },
  { label: 'Feedback tunnel', code: 'src(o0)\n  .scale(1.03)\n  .rotate(0.02)\n  .blend(osc(6, 0.1, 1.5).kaleid(4), 0.08)\n  .out()' },
  { label: 'Glowing cells', code: 'voronoi(8, 0.3, 0.3)\n  .modulate(osc(4, 0.1), 0.1)\n  .color(1, 0.5, 0.1)\n  .out()' },
  { label: 'Beat pulse (pattern)', code: 'osc(20, 0.05, 0.8)\n  .kaleid(H("3 4 5 6"))\n  .scale(H("1 1.4 1 1.2"))\n  .out()' },
  { label: 'Sound reactive (microphone)', code: 'osc(10, 0.1, () => a.fft[0] * 4)\n  .kaleid(4)\n  .out()' },
];

/** Effects to add to a sketch, as the calls Hydra reads. */
export const HYDRA_EFFECTS: Record<string, string[]> = {
  Geometry: ['kaleid(4)', 'pixelate(40, 40)', 'repeat(3, 3)', 'rotate(0, 0.2)', 'scale(1.5)', 'scrollX(0, 0.1)'],
  Colour: ['color(1, 0.5, 0.2)', 'colorama(0.1)', 'contrast(1.6)', 'hue(0.3)', 'invert()', 'posterize(4, 0.6)', 'saturate(2)'],
  Distort: ['modulate(noise(3), 0.2)', 'modulateRotate(osc(4), 0.5)', 'modulateScale(osc(8), 0.3)'],
  Mix: ['blend(src(o0), 0.7)', 'diff(osc(8, 0.1))', 'mult(voronoi(6))'],
  'With the music': ['scale(H("1 1.3"))', 'rotate(H("0 0.4 0.8 1.2"))', 'hue(H("0 0.25 0.5 0.75"))', 'scale(() => 1 + a.fft[0])'],
};

/** Adds an effect to the end of the last chain, before its `.out()`; an empty sketch gets a source first. */
export function addHydraEffect(code: string, effect: string): string {
  const sketch = code.trim() || 'osc(10, 0.1, 1)\n  .out()';
  const out = sketch.lastIndexOf('.out(');
  if (out < 0) return `${sketch}\n  .${effect}\n  .out()`;
  return `${sketch.slice(0, out).trimEnd()}\n  .${effect}\n  ${sketch.slice(out)}`;
}
