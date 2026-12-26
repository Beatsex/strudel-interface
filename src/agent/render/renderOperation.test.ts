import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe as suite, expect, it } from 'vitest';
import { clipAdd, projectNew, trackAdd, trackSet } from '../core/operations';
import { OPERATIONS } from '../registry';
import { asHeard } from './nodeAudio';
import { describe as describeAnalysis, render } from './renderOperation';
import type { Analysis } from './analyze';

const base = (): ReturnType<typeof projectNew>['project'] => projectNew({ name: 'T' }).project;

const analysis = (over: Partial<Analysis> = {}): Analysis => ({
  durationSeconds: 16,
  peakDb: -3,
  rmsDb: -14,
  clippedSamples: 0,
  lufs: -12,
  silentRanges: [],
  lowDb: -4,
  midDb: -3,
  highDb: -20,
  onsets: { count: 40, onGridRatio: 0.95, toleranceMs: 30 },
  ...over,
});

suite('describing a render', () => {
  it('reads out level, balance and hits', () => {
    const text = describeAnalysis(base(), analysis()).join(' ');
    expect(text).toContain('16 s at 120 bpm');
    expect(text).toContain('loudness -12 LUFS');
    expect(text).toContain('No clipping.');
    expect(text).toContain('40 hits found, 95% within 30 ms');
  });
  it('warns about clipping and names the bar where silence starts, counting from the loop window', () => {
    const project = { ...base(), bpm: 120, beatsPerCycle: 4, loopEnabled: true, loopStart: 4, loopEnd: 8 };
    // a bar is 2 s: 5 s into the render is the 3rd bar of the window, bar 7 of the song
    const text = describeAnalysis(project, analysis({ clippedSamples: 120, silentRanges: [{ fromSeconds: 5, toSeconds: 8 }] })).join(' ');
    expect(text).toContain('Clipping: 120 samples');
    expect(text).toContain('from bar 7 (5 s) to 8 s');
  });
});

suite('the render operation', () => {
  it('is offered by both adapters through the registry, without writing the project', () => {
    const spec = OPERATIONS.find((o) => o.name === 'render');
    expect(spec).toBeDefined();
    expect(spec!.changes).toBe(false);
    expect(spec!.params.map((p) => p.name)).toEqual(['out', 'tracks', 'allow-code']);
  });
  it('refuses a project without tracks', async () => {
    const result = await render(base(), { projectPath: '/tmp/none.json' });
    expect(result.ok).toBe(false);
  });

  it('refuses to run the code a project carries unless told to', async () => {
    const track = trackAdd(base(), { name: 'Lead', kind: 'code' }).project;
    const project = clipAdd(track, { track: 'Lead', startBar: 1, lengthBars: 1, code: 'globalThis.ran = 1' }).project;
    const result = await render(project, { projectPath: '/tmp/none.json' });
    expect(result.ok).toBe(false);
    expect(result.summary).toContain('allow-code');
    expect(globalThis).not.toHaveProperty('ran');
  });

  it('renders muted and not soloed tracks at gain 0, as the app plays them', () => {
    let project = trackAdd(trackAdd(base(), { name: 'A' }).project, { name: 'B' }).project;
    const gains = (p: typeof project) => asHeard(p).tracks.map((t) => t.mixer.gain);
    expect(gains(trackSet(project, { track: 'A', mute: true }).project)).toEqual([0, 0.75]);
    project = trackSet(project, { track: 'A', solo: true }).project;
    expect(gains(project)).toEqual([0.75, 0]);
  });

  // Renders for real: loads Strudel and node-web-audio-api and fetches sample packs. Run with RENDER_SMOKE=1.
  it.skipIf(!process.env.RENDER_SMOKE)(
    'renders a synth loop to a WAV with measurements and a spectrogram',
    async () => {
      const dir = mkdtempSync(join(tmpdir(), 'pc-render-'));
      let project = trackAdd(base(), { name: 'Lead', kind: 'code' }).project;
      project = clipAdd(project, { track: 'Lead', startBar: 5, lengthBars: 1, code: 's("sawtooth").note("c3 e3 g3 c4")' }).project;
      project = { ...project, loopEnabled: true, loopStart: 4, loopEnd: 5 };
      const result = await render(project, { projectPath: join(dir, 'song.json'), out: dir, allowCode: true });
      expect(result.ok).toBe(true);
      const files = (result.data as { files: Record<string, string> }).files;
      for (const f of Object.values(files)) expect(existsSync(f)).toBe(true);
      expect(readFileSync(files.wav).subarray(0, 4).toString()).toBe('RIFF');
      expect(readFileSync(files.spectrogram).subarray(1, 4).toString()).toBe('PNG');
      expect(result.summary).toMatch(/LUFS/);
      expect(result.summary).toContain('hits found');
    },
    180_000,
  );
});
