import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isValidProjectDocument } from '../types/project';
import { runCli } from './cli';

async function cli(dir: string, ...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = await runCli(argv, { out: (t) => out.push(t), err: (t) => err.push(t), cwd: dir });
  const text = out.join('\n');
  return { code, text, err: err.join('\n'), json: () => JSON.parse(text) };
}

describe('agent CLI', () => {
  it('builds a beat in a file, and the file stays a valid project', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    expect((await cli(dir, 'project', 'new', 'beat.json', '--name', 'Night')).code).toBe(0);
    expect((await cli(dir, 'track', 'add', 'beat.json', '--name', 'Beat', '--kind', 'drums')).code).toBe(0);
    expect((await cli(dir, 'clip', 'add', 'beat.json', '--track', 'Beat', '--start', '5', '--length', '1', '--grid', 'drums')).code).toBe(0);
    const set = await cli(dir, 'lane', 'set-step', 'beat.json', '--clip', 'Beat@5', '--lane', 'sd', '--step=5');
    expect(set.code).toBe(0);
    expect(set.json()).toMatchObject({ ok: true, summary: 'Lane sd in Beat@5 (16 steps/bar): bar 1: 5' });
    expect(set.json().code).toContain('s("~ ~ ~ ~ sd');
    expect(isValidProjectDocument(JSON.parse(readFileSync(join(dir, 'beat.json'), 'utf8')))).toBe(true);
  });

  it('--dry-run leaves the file byte for byte as it was', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    const before = readFileSync(join(dir, 'p.json'), 'utf8');
    const run = await cli(dir, 'track', 'add', 'p.json', '--name', 'Extra', '--dry-run');
    expect(run.json()).toMatchObject({ ok: true, dryRun: true });
    expect(readFileSync(join(dir, 'p.json'), 'utf8')).toBe(before);
  });

  it('a failed operation exits 1, lists candidates and does not write', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    const before = readFileSync(join(dir, 'p.json'), 'utf8');
    const run = await cli(dir, 'clip', 'add', 'p.json', '--track', 'Nope', '--start', '1', '--length', '1');
    expect(run.code).toBe(1);
    expect(run.json().error.candidates.length).toBeGreaterThan(0);
    expect(readFileSync(join(dir, 'p.json'), 'utf8')).toBe(before);
  });

  it('usage errors exit 2: unknown operation, missing or unknown option, wrong type, existing file', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json');
    expect((await cli(dir, 'track', 'explode', 'p.json')).err).toContain('Unknown operation');
    expect((await cli(dir, 'track', 'add', 'p.json')).err).toContain('--name is required');
    expect((await cli(dir, 'track', 'add', 'p.json', '--name', 'A', '--colour', 'red')).err).toContain('Unknown option --colour');
    expect((await cli(dir, 'clip', 'add', 'p.json', '--track', 'A', '--start', 'one', '--length', '1')).err).toContain('--start must be a number');
    expect((await cli(dir, 'project', 'new', 'p.json')).err).toContain('--force');
    expect((await cli(dir, 'project', 'new', 'p.json', '--force')).code).toBe(0);
  });

  it('mixes from the command line: negative dB, mute on and off, and no silent false', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json');
    await cli(dir, 'track', 'add', 'p.json', '--name', 'Bass');
    expect((await cli(dir, 'track', 'set', 'p.json', '--track', 'Bass', '--volume', '-6', '--pan', '-30', '--mute')).json().summary).toBe(
      'Track Bass: volume -6.0 dB, pan L30, muted',
    );
    expect((await cli(dir, 'track', 'set', 'p.json', '--track', 'Bass', '--mute', 'false')).json().summary).not.toContain('muted');
    const odd = await cli(dir, 'track', 'set', 'p.json', '--track', 'Bass', '--mute', 'off');
    expect(odd.code).toBe(2);
    expect(odd.err).toContain('--mute must be true or false');
  });

  it('refuses to read a file that is not a project', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    writeFileSync(join(dir, 'x.json'), '{"hello": 1}');
    expect((await cli(dir, 'project', 'show', 'x.json')).err).toContain('is not a Strudel Interface project');
  });

  it('--text prints the summary, candidates and code; --json adds the project to show', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    expect((await cli(dir, 'project', 'compile', 'p.json', '--text')).text).toMatch(/^Compiled .*\n\n/);
    expect((await cli(dir, 'project', 'show', 'p.json', '--json')).json().project.tracks.length).toBeGreaterThan(0);
    expect((await cli(dir, 'help')).text).toContain('lane set-pitch <file>');
  });

  it('runs as a process through npm run agent, with clean JSON on stdout', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    const run = spawnSync('npm', ['run', '-s', 'agent', '--', 'project', 'new', join(dir, 'p.json'), '--preset', 'midnight-electro'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({ ok: true });
  }, 30_000);

  it('runs a one-word operation: render stops early on a project without tracks', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    await cli(dir, 'project', 'new', 'p.json');
    const run = await cli(dir, 'render', 'p.json');
    expect(run.code).toBe(1);
    expect(run.json()).toMatchObject({ ok: false });
    expect((await cli(dir, 'render', '--help')).text).toContain('--tracks');
    expect((await cli(dir, 'render')).err).toContain('Usage');
  });
});
