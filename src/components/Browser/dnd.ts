/** A sample dragged out of the browser dock onto a step sequencer lane or a drum track in the arrangement. */
export const SAMPLE_MIME = 'application/x-patchcycle-sample';

interface HasTransfer {
  dataTransfer: DataTransfer | null;
}

export function startSampleDrag(e: React.DragEvent, name: string): void {
  e.dataTransfer.setData(SAMPLE_MIME, name);
  e.dataTransfer.setData('text/plain', name);
  e.dataTransfer.effectAllowed = 'copy';
}

/** Readable during dragover, when browsers hide the payload but still list the types. */
export function isSampleDrag(e: HasTransfer): boolean {
  return Array.from(e.dataTransfer?.types ?? []).includes(SAMPLE_MIME);
}

/** The dropped sound name, or null for anything that is not a browser sample. */
export function droppedSample(e: HasTransfer): string | null {
  const name = e.dataTransfer?.getData(SAMPLE_MIME)?.trim();
  return name ? name : null;
}
