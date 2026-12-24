import type { Page } from '@playwright/test';

/** 0.1 s of silence, or of a loud 400 Hz square wave: 8 kHz, mono, 8 bit. */
export function wavFile(loud = false): Buffer {
  const samples = 800;
  const wav = Buffer.alloc(44 + samples, 0x80);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + samples, 4);
  wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32);
  wav.writeUInt16LE(8, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(samples, 40);
  if (loud) for (let i = 0; i < samples; i++) wav[44 + i] = i % 20 < 10 ? 0xf0 : 0x10;
  return wav;
}

/**
 * Nothing leaves the machine. The sample packs are replaced by the drum sounds the opening Project plays,
 * because Strudel throws an uncaught error for every sound it cannot find.
 */
export async function stubNetwork(page: Page) {
  const headers = { 'access-control-allow-origin': '*' };
  const names = ['bd', 'sd', 'hh', 'oh'].flatMap((name) => [name, `RolandTR909_${name}`]);
  const pack = { _base: 'https://samples.test/', ...Object.fromEntries(names.map((name) => [name, ['silence.wav']])) };
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/strudel.json') || pathname.endsWith('/tidal-drum-machines.json')) return route.fulfill({ json: pack, headers });
      if (pathname.endsWith('/tidal-drum-machines-alias.json')) return route.fulfill({ json: {}, headers });
      if (pathname.endsWith('.wav')) return route.fulfill({ body: wavFile(), contentType: 'audio/wav', headers });
      return route.abort();
    },
  );
}
