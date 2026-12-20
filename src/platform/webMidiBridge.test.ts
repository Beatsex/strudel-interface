import { afterEach, describe, expect, it, vi } from 'vitest';
import { BridgeAccess, type Invoke } from './webMidiBridge';

function fakeBackend() {
  const ports = { inputs: [{ id: 'in1', name: 'Keys' }], outputs: [{ id: 'out1', name: 'Synth' }] };
  const calls: Array<[string, Record<string, unknown> | undefined]> = [];
  const invoke: Invoke = async (cmd, args) => {
    calls.push([cmd, args]);
    return cmd === 'midi_list_ports' ? structuredClone(ports) : undefined;
  };
  return { ports, calls, invoke };
}

afterEach(() => vi.useRealTimers());

describe('webMidiBridge', () => {
  it('lists backend ports as inputs and outputs', async () => {
    const { invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    expect([...access.inputs.values()].map((p) => p.name)).toEqual(['Keys']);
    expect([...access.outputs.values()].map((p) => p.name)).toEqual(['Synth']);
    expect(access.inputs.get('in1')?.type).toBe('input');
  });

  it('fires statechange for plugged and unplugged devices, and keeps port identity otherwise', async () => {
    const { ports, invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    const first = access.inputs.get('in1');
    const states: string[] = [];
    access.onstatechange = (e) => {
      const port = (e as unknown as { port: { name: string; state: string } }).port;
      states.push(`${port.name}:${port.state}`);
    };

    expect(await access.refresh()).toBe(false);
    expect(access.inputs.get('in1')).toBe(first);

    ports.inputs.push({ id: 'in2', name: 'Pads' });
    await access.refresh();
    ports.inputs = ports.inputs.filter((p) => p.id !== 'in1');
    await access.refresh();
    expect(states).toEqual(['Pads:connected', 'Keys:disconnected']);
    expect([...access.inputs.keys()]).toEqual(['in2']);
  });

  it('opens an input when a handler is attached and delivers messages as Uint8Array', async () => {
    const { calls, invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    const input = access.inputs.get('in1')!;
    const received: Uint8Array[] = [];
    input.onmidimessage = (e) => received.push((e as unknown as { data: Uint8Array }).data);
    await vi.waitFor(() => expect(calls).toContainEqual(['midi_open_input', { id: 'in1' }]));

    input.receive([0x90, 60, 100]);
    expect(received).toHaveLength(1);
    expect(received[0]).toBeInstanceOf(Uint8Array);
    expect([...received[0]]).toEqual([0x90, 60, 100]);

    input.onmidimessage = null;
    input.receive([0x80, 60, 0]);
    expect(received).toHaveLength(1);
  });

  it('opens an input for addEventListener("midimessage") too (what webmidi uses)', async () => {
    const { calls, invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    access.inputs.get('in1')!.addEventListener('midimessage', () => {});
    await vi.waitFor(() => expect(calls.some(([c]) => c === 'midi_open_input')).toBe(true));
  });

  it('sends to an output, opening it first', async () => {
    const { calls, invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    access.outputs.get('out1')!.send([0x90, 64, 90]);
    await vi.waitFor(() => expect(calls).toContainEqual(['midi_send', { id: 'out1', data: [0x90, 64, 90] }]));
    expect(calls.findIndex(([c]) => c === 'midi_open_output')).toBeLessThan(calls.findIndex(([c]) => c === 'midi_send'));
  });

  it('holds a timestamped send until its time and drops it on clear()', async () => {
    vi.useFakeTimers();
    const { calls, invoke } = fakeBackend();
    const access = new BridgeAccess(invoke);
    await access.refresh();
    const out = access.outputs.get('out1')!;
    const sent = () => calls.filter(([c]) => c === 'midi_send').length;

    out.send([0x90, 60, 100], performance.now() + 500);
    out.send([0x90, 62, 100], performance.now() + 800);
    await vi.advanceTimersByTimeAsync(400);
    expect(sent()).toBe(0);
    await vi.advanceTimersByTimeAsync(200);
    expect(sent()).toBe(1);
    out.clear();
    await vi.advanceTimersByTimeAsync(1000);
    expect(sent()).toBe(1);
  });
});
