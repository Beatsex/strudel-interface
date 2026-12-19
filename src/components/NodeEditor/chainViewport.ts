/** Smallest zoom at which node labels (9-11px) stay readable. */
export const MIN_READABLE_ZOOM = 0.85;

export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where to put the patch view. If the whole chain fits at a readable zoom, fit it (capped at 1).
 * Otherwise stay readable and start at the chain's left edge, where the signal flow begins,
 * instead of centering and cutting off both the sources and the output.
 */
export function chainViewport(b: Bounds, paneW: number, paneH: number, pad = 32) {
  const fitZoom = Math.min(1, (paneW - 2 * pad) / b.width, (paneH - 2 * pad) / b.height);
  const zoom = Math.max(fitZoom, MIN_READABLE_ZOOM);
  const center = (pane: number, start: number, size: number) => (pane - size * zoom) / 2 - start * zoom;
  const x = fitZoom >= MIN_READABLE_ZOOM ? center(paneW, b.x, b.width) : pad - b.x * zoom;
  // Vertically: center when it fits, else show the top.
  const y = b.height * zoom <= paneH - 2 * pad ? center(paneH, b.y, b.height) : pad - b.y * zoom;
  return { x, y, zoom };
}
