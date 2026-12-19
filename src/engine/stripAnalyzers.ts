/**
 * Remove every `.analyze(...)` call from compiled code. Analyser taps belong to the live
 * AudioContext and cannot connect to an offline one, so WAV export renders without them.
 */
export function stripAnalyzers(code: string): string {
  return code.replace(/\.analyze\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\)/g, '');
}
