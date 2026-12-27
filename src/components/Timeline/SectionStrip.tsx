import React, { useRef } from 'react';
import type { ContextMenuItem } from '../ContextMenu';
import { SECTION_NAME_LENGTH, jumpToSection, removeSection, renameSection, startRenaming, useSectionStore } from '../../store/sections';
import { selectBars } from '../../store/barRange';
import type { Section } from '../../types/project';
import { tr } from '../../i18n';

/** As wide as a name needs, not as the Section: a long one would scroll the Arrangement to its far end on focus. */
const INPUT_WIDTH = 140;

const NameInput: React.FC<{ section: Section }> = ({ section }) => {
  const cancelled = useRef(false);
  return (
    <input
      autoFocus
      aria-label={tr('Section name')}
      defaultValue={section.name}
      maxLength={SECTION_NAME_LENGTH}
      onFocus={(e) => e.currentTarget.select()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') cancelled.current = true;
        if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur();
      }}
      onBlur={(e) => {
        if (!cancelled.current) renameSection(section.id, e.currentTarget.value);
        startRenaming(null);
      }}
      style={{ width: INPUT_WIDTH }}
      className="h-full studio-well rounded-sm px-1 text-[11px] text-zinc-100 focus:outline-none ring-1 ring-amber-400/70"
    />
  );
};

/** The names of the song's parts above the ruler, each reaching to where the next one starts. */
export const SectionStrip: React.FC<{
  sections: Section[];
  totalBars: number;
  barWidth: number;
  openMenu: (e: React.MouseEvent, items: ContextMenuItem[]) => void;
}> = ({ sections, totalBars, barWidth, openMenu }) => {
  const renaming = useSectionStore((s) => s.renaming);
  return (
    <div className="h-5 shrink-0 relative bg-[var(--surface-1)] select-none">
      {sections.map((section, i) => {
        const end = sections[i + 1]?.startBar ?? totalBars;
        const left = section.startBar * barWidth;
        return (
          <div
            key={section.id}
            style={{
              // The name field of a Section near the end of the song stays inside it
              left: renaming === section.id ? Math.max(0, Math.min(left, totalBars * barWidth - INPUT_WIDTH)) : left,
              width: (end - section.startBar) * barWidth - 1,
            }}
            className={`absolute top-0.5 bottom-0 ${renaming === section.id ? 'z-30' : ''}`}
          >
            {renaming === section.id ? (
              <NameInput section={section} />
            ) : (
              <button
                type="button"
                onClick={() => jumpToSection(section)}
                onDoubleClick={() => startRenaming(section.id)}
                onKeyDown={(e) => {
                  if (e.key === 'F2') startRenaming(section.id);
                }}
                onContextMenu={(e) =>
                  openMenu(e, [
                    { label: tr('Go to section'), run: () => jumpToSection(section) },
                    { label: tr('Rename section'), run: () => startRenaming(section.id) },
                    { label: tr('Select its bars'), run: () => selectBars({ from: section.startBar, to: end }) },
                    { label: tr('Remove section'), danger: true, run: () => removeSection(section.id) },
                  ])
                }
                title={tr('{0}: click to play from here, double-click to rename, right-click for more', section.name)}
                className="w-full h-full block truncate text-left px-1.5 rounded-sm border-l-2 border-zinc-300 bg-[var(--surface-3)] text-[11px] leading-[18px] font-semibold text-zinc-100 hover:text-white hover:bg-white/15 cursor-pointer"
              >
                {section.name}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
};
