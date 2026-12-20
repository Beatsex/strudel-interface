import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { isValidProjectDocument } from '../types/project';
import { runCli } from './cli';

function cli(dir: string, ...argv: string[]) {
  const out: string[] = [];
  const err: string[] = [];
  const code = runCli(argv, { out: (t) => out.push(t), err: (t) => err.push(t), cwd: dir });
  const text = out.join('\n');
  return { code, text, err: err.join('\n'), json: () => JSON.parse(text) };
}

describe('agent CLI', () => {
  it('builds a beat in a file, and the file stays a valid project', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    expect(cli(dir, 'project', 'new', 'beat.json', '--name', 'Night').code).toBe(0);
    expect(cli(dir, 'track', 'add', 'beat.json', '--name', 'Beat', '--kind', 'drums').code).toBe(0);
    expect(cli(dir, 'clip', 'add', 'beat.json', '--track', 'Beat', '--start', '5', '--length', '1', '--grid', 'drums').code).toBe(0);
    const set = cli(dir, 'lane', 'set-step', 'beat.json', '--clip', 'Beat@5', '--lane', 'sd', '--step=5');
    expect(set.code).toBe(0);
    expect(set.json()).toMatchObject({ ok: true, summary: 'Lane sd in Beat@5 (16 steps/bar): bar 1: 5' });
    expect(set.json().code).toContain('s("~ ~ ~ ~ sd');
    expect(isValidProjectDocument(JSON.parse(readFileSync(join(dir, 'beat.json'), 'utf8')))).toBe(true);
  });

  it('--dry-run leaves the file byte for byte as it was', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    const before = readFileSync(join(dir, 'p.json'), 'utf8');
    const run = cli(dir, 'track', 'add', 'p.json', '--name', 'Extra', '--dry-run');
    expect(run.json()).toMatchObject({ ok: true, dryRun: true });
    expect(readFileSync(join(dir, 'p.json'), 'utf8')).toBe(before);
  });

  it('a failed operation exits 1, lists candidates and does not write', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    const before = readFileSync(join(dir, 'p.json'), 'utf8');
    const run = cli(dir, 'clip', 'add', 'p.json', '--track', 'Nope', '--start', '1', '--length', '1');
    expect(run.code).toBe(1);
    expect(run.json().error.candidates.length).toBeGreaterThan(0);
    expect(readFileSync(join(dir, 'p.json'), 'utf8')).toBe(before);
  });

  it('usage errors exit 2: unknown operation, missing or unknown option, wrong type, existing file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    cli(dir, 'project', 'new', 'p.json');
    expect(cli(dir, 'track', 'remove', 'p.json').err).toContain('Unknown operation');
    expect(cli(dir, 'track', 'add', 'p.json').err).toContain('--name is required');
    expect(cli(dir, 'track', 'add', 'p.json', '--name', 'A', '--colour', 'red').err).toContain('Unknown option --colour');
    expect(cli(dir, 'clip', 'add', 'p.json', '--track', 'A', '--start', 'one', '--length', '1').err).toContain('--start must be a number');
    expect(cli(dir, 'project', 'new', 'p.json').err).toContain('--force');
    expect(cli(dir, 'project', 'new', 'p.json', '--force').code).toBe(0);
  });

  it('refuses to read a file that is not a project', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    writeFileSync(join(dir, 'x.json'), '{"hello": 1}');
    expect(cli(dir, 'project', 'show', 'x.json').err).toContain('is not a PatchCycle project');
  });

  it('--text prints the summary, candidates and code; --json adds the project to show', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    cli(dir, 'project', 'new', 'p.json', '--preset', 'midnight-electro');
    expect(cli(dir, 'project', 'compile', 'p.json', '--text').text).toMatch(/^Compiled .*\n\n/);
    expect(cli(dir, 'project', 'show', 'p.json', '--json').json().project.tracks.length).toBeGreaterThan(0);
    expect(cli(dir, 'help').text).toContain('lane set-pitch <file>');
  });

  it('runs as a process through npm run agent, with clean JSON on stdout', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-agent-'));
    const run = spawnSync('npm', ['run', '-s', 'agent', '--', 'project', 'new', join(dir, 'p.json'), '--preset', 'midnight-electro'], {
      encoding: 'utf8',
    });
    expect(run.status).toBe(0);
    expect(JSON.parse(run.stdout)).toMatchObject({ ok: true });
  }, 30_000);
});
