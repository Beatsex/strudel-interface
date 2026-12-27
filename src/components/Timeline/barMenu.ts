import type { ContextMenuItem } from '../ContextMenu';
import { editSelectedBars } from '../../store/barRange';
import { MAX_BARS } from '../../types/project';
import type { BarRange } from '../../compiler/barEdit';
import { tr } from '../../i18n';

/** Whether the song may still grow by the selected bars. */
export const canGrow = ({ from, to }: BarRange, totalBars: number) => totalBars + to - from <= Math.max(MAX_BARS, totalBars);

/** The three things to do with selected bars, as the ruler's menu and the bar below the Arrangement offer them. */
export function barActions(range: BarRange, totalBars: number): ContextMenuItem[] {
  const full = !canGrow(range, totalBars);
  return [
    { label: tr('Insert empty bars'), disabled: full, run: () => editSelectedBars('insert') },
    { label: tr('Duplicate bars'), disabled: full, run: () => editSelectedBars('duplicate') },
    { label: tr('Delete bars'), danger: true, run: () => editSelectedBars('delete') },
  ];
}
