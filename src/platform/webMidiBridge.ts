import { isTauri } from './saveFile';

/**
 * Web MIDI for webviews that lack it (WebKit on macOS and Linux). Installs a `navigator.requestMIDIAccess`
 * backed by the Rust `midir` commands in `src-tauri/src/midi.rs`, so `midiLearn.ts` and `@strudel/midi`
 * work unchanged. A browser or a webview with native Web MIDI (Windows' WebView2) is left alone.
 */

interface PortInfo {
  id: string;
  name: string;
}
interface PortList {
  inputs: PortInfo[];
  outputs: PortInfo[];
}
interface MidiMessagePayload {
  id: string;
  data: number[];
  timestamp_us: number;
}
export type Invoke = (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;

const POLL_MS = 2000;

class BridgeMidiMessageEvent extends Event {
  readonly data: Uint8Array;
  constructor(data: Uint8Array) {
    super('midimessage');
    this.data = data;
  }
}

class BridgePort extends EventTarget {
  readonly manufacturer = '';
  readonly version = '';
  state: 'connected' | 'disconnected' = 'connected';
  connection: 'open' | 'closed' | 'pending' = 'closed';
  onstatechange: ((e: Event) => void) | null = null;

  constructor(
    protected readonly invoke: Invoke,
    readonly type: 'input' | 'output',
    readonly id: string,
    readonly name: string,
  ) {
    super();
  }

  protected backendOpen(): Promise<unknown> {
    return Promise.resolve();
  }
  protected backendClose(): Promise<unknown> {
    return Promise.resolve();
  }

  async open(): Promise<this> {
    if (this.connection === 'open') return this;
    this.connection = 'pending';
    try {
      await this.backendOpen();
      this.connection = 'open';
    } catch (err) {
      this.connection = 'closed';
      throw err;
    } finally {
      this.dispatch();
    }
    return this;
  }

  async close(): Promise<this> {
    if (this.connection === 'closed') return this;
    await this.backendClose();
    this.connection = 'closed';
    this.dispatch();
    return this;
  }

  markDisconnected(): void {
    this.state = 'disconnected';
    this.connection = 'closed';
    this.dispatch();
  }

  private dispatch(): void {
    const e = new Event('statechange');
    this.onstatechange?.(e);
    this.dispatchEvent(e);
  }
}

class BridgeInput extends BridgePort {
  private handler: ((e: Event) => void) | null = null;

  constructor(invoke: Invoke, id: string, name: string) {
    super(invoke, 'input', id, name);
  }

  get onmidimessage(): ((e: Event) => void) | null {
    return this.handler;
  }
  // Like the real API, assigning a handler opens the port implicitly
  set onmidimessage(fn: ((e: Event) => void) | null) {
    if (this.handler) this.removeEventListener('midimessage', this.handler);
    this.handler = fn;
    if (fn) {
      this.addEventListener('midimessage', fn);
      void this.open().catch(() => {});
    }
  }

  override addEventListener(...args: Parameters<EventTarget['addEventListener']>): void {
    super.addEventListener(...args);
    if (args[0] === 'midimessage') void this.open().catch(() => {});
  }

  protected override backendOpen() {
    return this.invoke('midi_open_input', { id: this.id });
  }
  protected override backendClose() {
    return this.invoke('midi_close_input', { id: this.id });
  }

  receive(data: number[]): void {
    const e = new BridgeMidiMessageEvent(Uint8Array.from(data));
    this.dispatchEvent(e);
  }
}

class BridgeOutput extends BridgePort {
  private pending = new Set<ReturnType<typeof setTimeout>>();

  constructor(invoke: Invoke, id: string, name: string) {
    super(invoke, 'output', id, name);
  }

  protected override backendOpen() {
    return this.invoke('midi_open_output', { id: this.id });
  }
  protected override async backendClose() {
    this.clear();
    await this.invoke('midi_close_output', { id: this.id });
  }

  /** `timestamp` is in `performance.now()` milliseconds, as in the Web MIDI spec. */
  send(data: ArrayLike<number>, timestamp?: number): void {
    const bytes = Array.from(data);
    const post = () => {
      void this.open()
        .then(() => this.invoke('midi_send', { id: this.id, data: bytes }))
        .catch((err) => console.warn('[webMidiBridge] send failed', err));
    };
    const delay = timestamp !== undefined ? timestamp - performance.now() : 0;
    if (delay > 1) {
      const t = setTimeout(() => {
        this.pending.delete(t);
        post();
      }, delay);
      this.pending.add(t);
    } else post();
  }

  /** Drop messages that are scheduled but not sent yet. */
  clear(): void {
    for (const t of this.pending) clearTimeout(t);
    this.pending.clear();
  }
}

export class BridgeAccess extends EventTarget {
  readonly sysexEnabled = false;
  readonly inputs = new Map<string, BridgeInput>();
  readonly outputs = new Map<string, BridgeOutput>();
  onstatechange: ((e: Event) => void) | null = null;

  constructor(private readonly invoke: Invoke) {
    super();
  }

  /** Reconcile the port maps with the backend, firing `statechange` when something changed. */
  async refresh(): Promise<boolean> {
    const list = (await this.invoke('midi_list_ports')) as PortList;
    let changed = false;
    const sync = <P extends BridgePort>(
      map: Map<string, P>,
      ports: PortInfo[],
      make: (p: PortInfo) => P,
    ) => {
      const seen = new Set(ports.map((p) => p.id));
      for (const [id, port] of map) {
        if (seen.has(id)) continue;
        map.delete(id);
        port.markDisconnected();
        this.emit(port);
        changed = true;
      }
      for (const info of ports) {
        if (map.has(info.id)) continue;
        const port = make(info);
        map.set(info.id, port);
        this.emit(port);
        changed = true;
      }
    };
    sync(this.inputs, list.inputs, (p) => new BridgeInput(this.invoke, p.id, p.name));
    sync(this.outputs, list.outputs, (p) => new BridgeOutput(this.invoke, p.id, p.name));
    return changed;
  }

  private emit(port: BridgePort): void {
    const e = Object.assign(new Event('statechange'), { port });
    this.onstatechange?.(e);
    this.dispatchEvent(e);
  }
}

let installed = false;

/**
 * Installs the bridge if this is the desktop shell and the webview has no Web MIDI of its own.
 * Synchronous on purpose: `@strudel/midi` feature-detects `navigator.requestMIDIAccess` at load time.
 * The Tauri modules are only imported on the first call to it.
 */
export function installWebMidiBridge(): boolean {
  if (installed || !isTauri() || typeof navigator.requestMIDIAccess === 'function') return false;
  installed = true;
  let access: Promise<BridgeAccess> | null = null;

  const connect = async (): Promise<BridgeAccess> => {
    const [{ invoke }, { listen }] = await Promise.all([
      import('@tauri-apps/api/core'),
      import('@tauri-apps/api/event'),
    ]);
    const created = new BridgeAccess(invoke as Invoke);
    await listen<MidiMessagePayload>('midi://message', ({ payload }) => {
      created.inputs.get(payload.id)?.receive(payload.data);
    });
    await created.refresh();
    // The backend has no hot-plug callback, so poll the (cheap) port list
    setInterval(() => void created.refresh().catch(() => {}), POLL_MS);
    return created;
  };

  navigator.requestMIDIAccess = () => {
    // A failed first attempt must not poison later calls
    access ??= connect().catch((err) => {
      access = null;
      throw err;
    });
    return access as unknown as Promise<MIDIAccess>;
  };
  return true;
}
