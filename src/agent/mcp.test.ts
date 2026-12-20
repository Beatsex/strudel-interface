import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { createAgentServer } from './mcp';
import { OPERATIONS } from './registry';

async function connect(cwd: string) {
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await createAgentServer(cwd).connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  return client;
}

const body = (r: Awaited<ReturnType<Client['callTool']>>) => (r.content as { text: string }[])[0].text;

describe('agent MCP server', () => {
  it('lists one tool per operation with required options', async () => {
    const client = await connect(tmpdir());
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(OPERATIONS.map((o) => o.name.replace(/[ -]/g, '_')));
    const setStep = tools.find((t) => t.name === 'lane_set_step')!;
    expect(setStep.inputSchema.required).toEqual(['file', 'clip', 'lane', 'step']);
    expect(tools.find((t) => t.name === 'render')!.inputSchema.required).toEqual(['file']);
  });

  it('builds a beat in a file through tool calls', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-mcp-'));
    const client = await connect(dir);
    const call = (name: string, args: Record<string, unknown>) => client.callTool({ name, arguments: { file: 'beat.json', ...args } });
    expect((await call('project_new', {})).isError).toBe(false);
    await call('track_add', { name: 'Beat', kind: 'drums' });
    await call('clip_add', { track: 'Beat', start: 5, length: 1, grid: 'drums' });
    const set = await call('lane_set_step', { clip: 'Beat@5', lane: 'sd', step: 5 });
    expect(set.isError).toBe(false);
    expect(JSON.parse(body(set))).toMatchObject({ ok: true, summary: 'Lane sd in Beat@5 (16 steps/bar): bar 1: 5' });
    const saved = JSON.parse(readFileSync(join(dir, 'beat.json'), 'utf8'));
    expect(saved.tracks[0].clips[1].grid.drumLanes.find((l: { sound: string }) => l.sound === 'sd').steps).toEqual([4]);
  });

  it('reports failures and bad calls as errors', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-mcp-'));
    const client = await connect(dir);
    await client.callTool({ name: 'project_new', arguments: { file: 'p.json', preset: 'midnight-electro' } });
    const unknown = await client.callTool({ name: 'track_list', arguments: { file: 'nope.json' } });
    expect(unknown.isError).toBe(true);
    expect(body(unknown)).toContain('No such file');
    const missing = await client.callTool({ name: 'track_add', arguments: { file: 'p.json' } });
    expect(body(missing)).toContain('name is required');
    const failed = await client.callTool({ name: 'clip_add', arguments: { file: 'p.json', track: 'Nope', start: 1, length: 1 } });
    expect(failed.isError).toBe(true);
    expect(JSON.parse(body(failed)).error.candidates.length).toBeGreaterThan(0);
  });

  it('serves over stdio through npm run agent:mcp', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pc-mcp-'));
    const transport = new StdioClientTransport({ command: 'npm', args: ['run', '-s', 'agent:mcp'], cwd: process.cwd(), stderr: 'ignore' });
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(transport);
    const made = await client.callTool({ name: 'project_new', arguments: { file: join(dir, 'p.json'), preset: 'midnight-electro' } });
    expect(JSON.parse(body(made)).ok).toBe(true);
    await client.close();
  }, 30_000);
});
