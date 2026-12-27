import type { ContextMenuItem } from '../ContextMenu';
import { addSection, removeSection, startRenaming } from '../../store/sections';
import type { Section } from '../../types/project';
import { tr } from '../../i18n';

/** What the ruler's menu offers for the Section that starts at this bar, or for starting one there. */
export function sectionMenu(sections: Section[], bar: number): ContextMenuItem[] {
  const here = sections.find((s) => s.startBar === bar);
  if (!here) return [{ label: tr('Add section at bar {0}', bar + 1), run: () => addSection(bar) }];
  return [
    { label: tr('Rename section'), run: () => startRenaming(here.id) },
    { label: tr('Remove section'), danger: true, run: () => removeSection(here.id) },
  ];
}
