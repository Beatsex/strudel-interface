import { expect, test, vi } from 'vitest';
import { cachingFetch } from './soundCache';

function setup() {
  const store = new Map<string, Response>();
  const cache = {
    match: async (key: string) => store.get(key)?.clone(),
    put: async (key: string, value: Response) => void store.set(key, value),
  } as unknown as Cache;
  const network = vi.fn<typeof fetch>(async () => new Response('new'));
  return { store, network, get: cachingFetch(network, async () => cache) };
}

test('a sound is downloaded once', async () => {
  const { network, get } = setup();
  await get('https://x.test/bd.wav');
  expect(await (await get('https://x.test/bd.wav')).text()).toBe('new');
  expect(network).toHaveBeenCalledTimes(1);
});

test('a sample map is refreshed online and served from the cache offline', async () => {
  const { network, get } = setup();
  await get('https://x.test/strudel.json');
  network.mockResolvedValueOnce(new Response('newer'));
  expect(await (await get('https://x.test/strudel.json')).text()).toBe('newer');
  network.mockRejectedValueOnce(new TypeError('offline'));
  expect(await (await get('https://x.test/strudel.json')).text()).toBe('newer');
});

test('errors and other requests are not stored', async () => {
  const { store, network, get } = setup();
  network.mockResolvedValueOnce(new Response('no', { status: 404 }));
  expect((await get('https://x.test/bd.wav')).status).toBe(404);
  await get('https://x.test/page.html');
  await get('https://x.test/bd.wav', { method: 'POST' });
  await get('blob:https://x.test/1.wav');
  expect(store.size).toBe(0);
});
