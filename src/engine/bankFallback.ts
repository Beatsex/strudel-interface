import { soundMap } from 'superdough';

/**
 * The note with everything left out that would keep it from sounding.
 * A bank prefixes the sound name (`RolandTR808` + `bd` plays `RolandTR808_bd`). When the bank has no such
 * sound but the plain name exists, as for a sample picked from the browser, play that instead of nothing.
 */
export function playableSounds(
  value: Record<string, unknown>,
  sounds: Record<string, unknown> = soundMap.get(),
): Record<string, unknown> {
  const has = (name: string) => name.toLowerCase() in sounds;
  // superdough drops the whole note when the sound that shapes its reverb is missing or is no sample
  if (typeof value.ir === 'string' && !(sounds[value.ir.toLowerCase()] as { data?: { samples?: unknown } } | undefined)?.data?.samples) {
    const { ir: _missing, ...withoutIr } = value;
    void _missing;
    return playableSounds(withoutIr, sounds);
  }
  const { bank, ...rest } = value;
  if (!bank || typeof value.s !== 'string') return value;
  return !has(`${bank}_${value.s}`) && has(value.s) ? rest : value;
}
