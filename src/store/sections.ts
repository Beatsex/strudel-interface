import { create } from 'zustand';
import { strudelEngine } from '../engine/strudelEngine';
import { tr } from '../i18n';
import { sectionsOf, type Section } from '../types/project';
import { commitProject } from './history';
import { makeId, useProjectStore } from './useProjectStore';

/** Which Section's name is being typed. View state: not part of the Project or its history. */
export const useSectionStore = create<{ renaming: string | null }>(() => ({ renaming: null }));

export const startRenaming = (id: string | null) => useSectionStore.setState({ renaming: id });

useProjectStore.subscribe((state, prev) => {
  if (state.openId !== prev.openId) startRenaming(null);
});

/** Sent with a bar number, for the Arrangement to scroll there. */
export const SHOW_BAR_EVENT = 'patchcycle:show-bar';

/** Longer names would not be readable above the Arrangement anyway. */
export const SECTION_NAME_LENGTH = 40;

const project = () => useProjectStore.getState().project;
const commitSections = (sections: Section[]) => commitProject({ ...project(), sections });

/** Where the playhead is, in bars from the start of the song. */
const playheadBar = () => (project().loopEnabled ? project().loopStart : 0) + strudelEngine.position();

const sectionAtPlayhead = () => {
  const bar = playheadBar();
  return sectionsOf(project()).filter((s) => s.startBar <= bar).at(-1);
};

/** Starts a Section at the bar and lets its name be typed; where one starts already, that one is renamed. */
export function addSection(bar: number) {
  const sections = sectionsOf(project());
  const existing = sections.find((s) => s.startBar === bar);
  if (existing) return startRenaming(existing.id);
  const names = new Set(sections.map((s) => s.name));
  let n = 1;
  while (names.has(tr('Section {0}', n))) n++;
  const section = { id: makeId('section'), name: tr('Section {0}', n), startBar: bar };
  commitSections([...sections, section].sort((a, b) => a.startBar - b.startBar));
  startRenaming(section.id);
}

/** An empty name keeps the old one. */
export function renameSection(id: string, name: string) {
  const next = name.trim().slice(0, SECTION_NAME_LENGTH);
  const sections = sectionsOf(project());
  if (next && sections.some((s) => s.id === id && s.name !== next)) commitSections(sections.map((s) => (s.id === id ? { ...s, name: next } : s)));
}

export function removeSection(id: string) {
  commitSections(sectionsOf(project()).filter((s) => s.id !== id));
}

/** Moves playback to the Section's first bar. A loop that does not reach there is switched off, or playback could not. */
export function jumpToSection({ startBar }: Section) {
  const { loopEnabled, loopStart, loopEnd, totalBars } = project();
  if (loopEnabled && (startBar < loopStart || startBar >= loopEnd)) {
    useProjectStore.getState().toggleLoop();
    // The app passes the new length on only after it has rendered, too late for the jump
    strudelEngine.setLoopLength(totalBars);
  }
  strudelEngine.seek(startBar - (project().loopEnabled ? project().loopStart : 0));
  window.dispatchEvent(new CustomEvent<number>(SHOW_BAR_EVENT, { detail: startBar }));
}

export function addSectionAtPlayhead() {
  addSection(Math.max(0, Math.min(project().totalBars - 1, Math.floor(playheadBar()))));
}

export function goToNextSection() {
  const bar = playheadBar();
  const next = sectionsOf(project()).find((s) => s.startBar > bar);
  if (next) jumpToSection(next);
}

/** Like "Back one bar": first to the start of the Section that is playing, unless it has only just begun. */
export function goToPreviousSection() {
  const bar = playheadBar() - 0.25;
  const previous = sectionsOf(project()).filter((s) => s.startBar < bar).at(-1);
  if (previous) jumpToSection(previous);
}

export function renameSectionAtPlayhead() {
  const section = sectionAtPlayhead();
  if (section) startRenaming(section.id);
}

export function removeSectionAtPlayhead() {
  const section = sectionAtPlayhead();
  if (section) removeSection(section.id);
}
