import { isTauri } from './saveFile';

// Keeps every sound the desktop app downloads, so it plays again without internet.
const AUDIO = /\.(wav|mp3|ogg|flac|aiff?|m4a)$/i;
// Sample maps (.json) and soundfonts (.js) can change, so these ask the network first.
const INDEX = /\.(json|js)$/i;

type Fetch = typeof fetch;

export function cachingFetch(network: Fetch, open: () => Promise<Cache>): Fetch {
  return async (input, init) => {
    const request = input instanceof Request ? input : null;
    const url = new URL(request?.url ?? String(input), globalThis.location?.href);
    const audio = AUDIO.test(url.pathname);
    // The app's own files and Tauri's IPC are local already.
    const remote = url.protocol === 'https:' && url.hostname !== globalThis.location?.hostname;
    if (!remote || (init?.method ?? request?.method ?? 'GET') !== 'GET' || !(audio || INDEX.test(url.pathname))) {
      return network(input, init);
    }
    const cache = await open().catch(() => null);
    const stored = () => cache?.match(url.href);
    // shortcut: a sound replaced under the same address stays old; add a "clear sounds" action if that comes up.
    if (audio) {
      const hit = await stored();
      if (hit) return hit;
    }
    try {
      const response = await network(input, init);
      // A full disk must not stop the sound that just arrived.
      if (response.ok) await cache?.put(url.href, response.clone()).catch(() => {});
      else return (await stored()) ?? response;
      return response;
    } catch (error) {
      const hit = await stored();
      if (hit) return hit;
      throw error;
    }
  };
}

export function installSoundCache(): void {
  if (!isTauri() || typeof caches === 'undefined') return;
  window.fetch = cachingFetch(window.fetch.bind(window), () => caches.open('sounds'));
  // Asks the webview not to drop the cache when disk space runs low.
  void navigator.storage?.persist?.();
}
