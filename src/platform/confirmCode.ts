import { tr } from '../i18n';
import { carriesCode } from '../store/carriesCode';
import type { ProjectDocument } from '../types/project';

/**
 * Before a Project from a link or a file is opened: its code runs with the app's access, saved projects included,
 * so the listener has to say yes first. Resolves true for a Project without code.
 */
export async function confirmCode(doc: ProjectDocument): Promise<boolean> {
  // The desktop app's confirm answers with a promise
  return !carriesCode(doc) || (await window.confirm(tr('This project contains code that runs when you play it or show its visuals. The code can read your saved projects. Open it only if you trust where it comes from.')));
}
