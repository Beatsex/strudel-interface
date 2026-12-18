import type { ProjectDocument } from '../types/project';

/**
 * Mutable in-memory store for real-time numeric parameters (knobs, faders, mutes, solos).
 * Bound into Strudel's evalScope via ref(() => ...) so dragging any knob or toggling
 * mute/solo updates live audio with ZERO code re-evaluation and ZERO clock drift.
 */
class LiveParamStore {
  private values = new Map<string, number>();

  set(key: string, value: number): void {
    this.values.set(key, value);
  }

  get(key: string, fallback = 0): number {
    const val = this.values.get(key);
    return val !== undefined && Number.isFinite(val) ? val : fallback;
  }

  /**
   * Synchronize all numeric node parameters and mixer effective gains/pans
   * from a ProjectDocument into the mutable map.
   */
  syncFromProject(project: ProjectDocument): void {
    const hasSolo = project.tracks.some((t) => t.mixer.solo);

    for (const track of project.tracks) {
      const isAudible = hasSolo ? track.mixer.solo : !track.mixer.muted;
      const effectiveGain = isAudible ? track.mixer.gain : 0;
      this.values.set(mixerKey(track.id, 'gain'), effectiveGain);
      this.values.set(mixerKey(track.id, 'pan'), track.mixer.pan);

      for (const node of track.nodes) {
        for (const [paramName, paramVal] of Object.entries(node.params)) {
          if (typeof paramVal === 'number' && Number.isFinite(paramVal)) {
            this.values.set(nodeParamKey(node.id, paramName), paramVal);
          }
        }
      }
    }
  }
}

export function nodeParamKey(nodeId: string, param: string): string {
  return `n:${nodeId}:${param}`;
}

export function mixerKey(trackId: string, param: 'gain' | 'pan'): string {
  return `m:${trackId}:${param}`;
}

export const liveParams = new LiveParamStore();
