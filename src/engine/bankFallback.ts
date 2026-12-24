import { soundMap } from 'superdough';

/**
 * A bank prefixes the sound name (`RolandTR808` + `bd` plays `RolandTR808_bd`). When the bank has no such
 * sound but the plain name exists, as for a sample picked from the browser, play that instead of nothing.
 */
export function withoutMissingBank(
  value: Record<string, unknown>,
  sounds: Record<string, unknown> = soundMap.get(),
): Record<string, unknown> {
  const { bank, ...rest } = value;
  if (!bank || typeof value.s !== 'string') return value;
  const has = (name: string) => name.toLowerCase() in sounds;
  return !has(`${bank}_${value.s}`) && has(value.s) ? rest : value;
}
