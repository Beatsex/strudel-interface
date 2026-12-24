import { expect, test, type Page } from '@playwright/test';

/** 0.1 s of silence: 8 kHz, mono, 8 bit. */
function silentWav(): Buffer {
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
  return wav;
}

/**
 * Nothing leaves the machine. The sample packs are replaced by the drum sounds the opening Project plays,
 * because Strudel throws an uncaught error for every sound it cannot find.
 */
async function stubNetwork(page: Page) {
  const headers = { 'access-control-allow-origin': '*' };
  const names = ['bd', 'sd', 'hh', 'oh'].flatMap((name) => [name, `RolandTR909_${name}`]);
  const pack = { _base: 'https://samples.test/', ...Object.fromEntries(names.map((name) => [name, ['silence.wav']])) };
  await page.route(
    (url) => url.hostname !== '127.0.0.1',
    (route) => {
      const { pathname } = new URL(route.request().url());
      if (pathname.endsWith('/strudel.json') || pathname.endsWith('/tidal-drum-machines.json')) return route.fulfill({ json: pack, headers });
      if (pathname.endsWith('/tidal-drum-machines-alias.json')) return route.fulfill({ json: {}, headers });
      if (pathname.endsWith('.wav')) return route.fulfill({ body: silentWav(), contentType: 'audio/wav', headers });
      return route.abort();
    },
  );
}

test('play, edit a Clip, reload and find the edit still there', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await stubNetwork(page);
  await page.goto('/');

  const clock = page.getByText(/^\d\d:\d:\d$/);
  await expect(clock).toHaveText('01:1:1');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  // Past the first beat: the transport really runs, not just the button label
  await expect(clock).toHaveText(/^(?!01:1:)/);
  await page.getByRole('button', { name: 'Stop', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  await expect(clock).toHaveText('01:1:1');

  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await page.getByRole('button', { name: 'Start Empty Grid' }).click();
  const step = page.getByRole('button', { name: 'sbd step 2', exact: true });
  await expect(step).toHaveAttribute('aria-pressed', 'false');
  await step.click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');

  // Autosave runs 500 ms after the edit; a later, longer timer in the same page always fires after it
  await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 600)));
  await page.reload();
  await page.getByRole('button', { name: 'Clip Editor' }).click();
  await expect(step).toHaveAttribute('aria-pressed', 'true');

  expect(errors).toEqual([]);
});
