export interface SampleSound {
  name: string;
  /** How many samples the name holds (`n` 0..count-1 picks one). */
  count: number;
  /** Where it came from, e.g. "tidalcycles/uzu-drumkit", or "local" for uploads. */
  pack: string;
}

type SoundEntry = { data?: { type?: unknown; samples?: unknown; baseUrl?: unknown } };

/** "https://raw.githubusercontent.com/owner/repo/main/..." or "github:owner/repo" -> "owner/repo". */
export function packLabel(baseUrl: unknown): string {
  if (typeof baseUrl !== 'string' || !baseUrl) return 'local';
  const gh = baseUrl.match(/^github:([^/]+\/[^/]+)/) ?? baseUrl.match(/githubusercontent\.com\/([^/]+\/[^/]+)/);
  if (gh) return gh[1];
  if (baseUrl.startsWith('blob:')) return 'local';
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return baseUrl;
  }
}

/** Sample and wavetable sounds from superdough's sound map, sorted by name. Synths are left out. */
export function catalogFromSoundMap(map: Record<string, SoundEntry>): SampleSound[] {
  const out: SampleSound[] = [];
  for (const [name, entry] of Object.entries(map)) {
    // A pack's base URL, which superdough registers like a sound
    if (name === '_base') continue;
    const { type, samples, baseUrl } = entry?.data ?? {};
    if (type !== 'sample' && type !== 'wavetable') continue;
    const count = Array.isArray(samples)
      ? samples.length
      : samples && typeof samples === 'object'
        ? Object.keys(samples).length
        : 1;
    const firstUrl = Array.isArray(samples) && typeof samples[0] === 'string' ? samples[0] : '';
    out.push({ name, count, pack: packLabel(baseUrl || (firstUrl.startsWith('blob:') ? firstUrl : '')) });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Case-insensitive match on name or pack; every space-separated word must match. */
export function filterSounds(list: SampleSound[], query: string): SampleSound[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return list;
  return list.filter((s) => {
    const hay = `${s.name} ${s.pack}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}
