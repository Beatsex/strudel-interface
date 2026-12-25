export const LOOKAHEAD_SECONDS: number;
export class Limiter {
  constructor(sampleRate: number);
  process(input: Float32Array[], out: Float32Array[], ceiling: number, release: number, on: boolean): number;
}
