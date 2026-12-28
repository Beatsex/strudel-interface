import { toggleKeyboard, toggleNoteRecording } from '../store/useKeyboardStore';
import { tapTempo } from '../store/tapTempo';
import { useHintStore } from '../store/useHintStore';
import { STEP_EDIT_EVENT } from '../compiler/lane';
import { STRUM_EVENT } from '../compiler/strum';
import { HUMANIZE_EVENT } from '../compiler/humanize';
import { ROLL_EVENT, ROLL_LABELS } from '../compiler/roll';
import { NOTE_TOOL_EVENT, NOTE_TOOLS } from '../compiler/noteTools';
import { runExport } from './ExportMenu';
import { importSong } from '../store/localSamples';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMenu } from './useMenu';
import { Search } from 'lucide-react';
import { type Command, filterCommands, formatShortcut, isTypingTarget, matchesShortcut } from '../commands';
import { PRESET_PROJECTS } from '../store/presets';
import { strudelEngine } from '../engine/strudelEngine';
import { saveCurrentProject } from './ProjectsPopover';
import { openProjectFile, readLiveFolder } from '../platform/openProjectFile';
import { pickFolder } from '../platform/readFolder';
import { chooseLiveSet } from './LiveSetChooser';
import { saveProjectFile } from '../platform/saveProjectFile';
import { THEMES, applyTheme } from '../theme';
import { setTooltips, tooltipsEnabled } from '../tooltips';
import { useProjectStore } from '../store/useProjectStore';
import { toggleLane } from '../store/automation';
import { useViewStore } from '../store/useViewStore';
import { NODE_TEMPLATES, type PatchNodeType } from '../types/project';
import { TIMELINE_ZOOM_EVENT, type TimelineZoomAction } from './Timeline/timelineZoom';
import { copiedClip, copyClip, pasteAtCursor } from '../store/clipClipboard';
import { tr, trMessage } from '../i18n';
import { editSelectedBars } from '../store/barRange';
import { addSectionAtPlayhead, goToNextSection, goToPreviousSection, removeSectionAtPlayhead, renameSectionAtPlayhead, selectSectionBarsAtPlayhead } from '../store/sections';
import { confirmCode } from '../platform/confirmCode';

interface CommandPaletteProps {
  isPlaying: boolean;
  onPlay: () => void | Promise<void>;
  onStop: () => void;
}

const PALETTE_SHORTCUT = 'Mod+K';
/** Dispatch on window to open the palette from a button. */
export const OPEN_PALETTE_EVENT = 'patchcycle:open-command-palette';

/** The fade fields are in the bar of the selected Clip; without one there is nothing to fade. */
const focusFade = (id: string) => setTimeout(() => document.querySelector<HTMLInputElement>(`#${id}`)?.select());

const selectedClipExists = () => {
  const { project, selectedTrackId, selectedClipId } = useProjectStore.getState();
  return Boolean(project.tracks.find((t) => t.id === selectedTrackId)?.clips.some((c) => c.id === selectedClipId));
};

function buildCommands({ isPlaying, onPlay, onStop }: CommandPaletteProps): Command[] {
  // Read state at run time so the list does not need to rebuild on every store change.
  const s = () => useProjectStore.getState();
  const stepTrack = (delta: number) => {
    const { project, selectedTrackId, selectTrack } = s();
    const i = project.tracks.findIndex((t) => t.id === selectedTrackId);
    const next = project.tracks[i + delta];
    if (next) selectTrack(next.id);
  };
  const zoomTimeline = (action: TimelineZoomAction) =>
    window.dispatchEvent(new CustomEvent<TimelineZoomAction>(TIMELINE_ZOOM_EVENT, { detail: action }));

  return [
    { id: 'transport.toggle', group: tr('Transport'), label: isPlaying ? tr('Stop') : tr('Play'), shortcut: 'Space', run: () => (isPlaying ? onStop() : void onPlay()) },
    { id: 'transport.start', group: tr('Transport'), label: tr('Go to start'), shortcut: 'Home', run: () => strudelEngine.seek(0) },
    { id: 'transport.back', group: tr('Transport'), label: tr('Back one bar'), shortcut: 'ArrowLeft', run: () => strudelEngine.stepBar(-1) },
    { id: 'transport.forward', group: tr('Transport'), label: tr('Forward one bar'), shortcut: 'ArrowRight', run: () => strudelEngine.stepBar(1) },
    { id: 'transport.loop', group: tr('Transport'), label: tr('Toggle loop range'), shortcut: 'L', run: () => s().toggleLoop() },
    { id: 'keyboard.toggle', group: tr('Transport'), label: tr('Play with the keyboard'), shortcut: 'Shift+K', run: () => toggleKeyboard() },
    {
      id: 'keyboard.record',
      group: tr('Transport'),
      label: tr('Record notes'),
      run: () => {
        toggleKeyboard(true);
        toggleNoteRecording(() => void onPlay());
      },
    },
    { id: 'transport.tap', group: tr('Transport'), label: tr('Tap tempo'), shortcut: 'T', run: () => tapTempo() },
    { id: 'view.patch', group: tr('View'), label: tr('Show patcher'), shortcut: '1', run: () => s().setBottomTab('patch') },
    { id: 'view.clip', group: tr('View'), label: tr('Show clip editor'), shortcut: '2', run: () => s().setBottomTab('clip') },
    { id: 'view.mixer', group: tr('View'), label: tr('Toggle mixer'), shortcut: 'M', run: () => s().toggleMixer() },
    { id: 'view.code', group: tr('View'), label: tr('Toggle Strudel code panel'), shortcut: 'C', run: () => s().toggleCodeInspector() },
    { id: 'track.prev', group: tr('Track'), label: tr('Select previous track'), shortcut: '[', run: () => stepTrack(-1) },
    { id: 'track.next', group: tr('Track'), label: tr('Select next track'), shortcut: ']', run: () => stepTrack(1) },
    { id: 'track.add.synth', group: tr('Track'), label: tr('Add synth track'), run: () => s().addTrack('synth') },
    { id: 'track.add.drums', group: tr('Track'), label: tr('Add drum track'), run: () => s().addTrack('drums') },
    { id: 'track.add.code', group: tr('Track'), label: tr('Add code track'), run: () => s().addTrack('code') },
    { id: 'track.delete', group: tr('Track'), label: tr('Delete selected track'), run: () => s().deleteTrack(s().selectedTrackId) },
    {
      id: 'clip.split',
      group: tr('Clip'),
      label: tr('Split selected clip at the playhead'),
      shortcut: 'Mod+E',
      run: () => s().splitSelectedClip(),
    },
    {
      id: 'clip.duplicate',
      group: tr('Clip'),
      label: tr('Duplicate selected clip'),
      shortcut: 'Mod+B',
      keys: ['D'],
      run: () => {
        const { selectedTrackId, selectedClipId, duplicateClip } = s();
        if (selectedClipId) duplicateClip(selectedTrackId, selectedClipId);
      },
    },
    {
      id: 'clip.duplicateLinked',
      group: tr('Clip'),
      label: tr('Duplicate selected clip linked'),
      run: () => {
        const { selectedTrackId, selectedClipId, duplicateClip } = s();
        if (selectedClipId) duplicateClip(selectedTrackId, selectedClipId, true);
      },
    },
    {
      id: 'clip.makeUnique',
      group: tr('Clip'),
      label: tr('Make selected clip unique'),
      run: () => {
        const { selectedTrackId, selectedClipId, makeClipUnique } = s();
        if (selectedClipId) makeClipUnique(selectedTrackId, selectedClipId);
      },
    },
    {
      id: 'track.automation',
      group: tr('Track'),
      label: tr('Show or hide automation of the selected track'),
      run: () => {
        const track = s().project.tracks.find((t) => t.id === s().selectedTrackId);
        if (track) toggleLane(track);
      },
    },
    { id: 'clip.fadeIn', group: tr('Clip'), label: tr('Fade in selected clip'), run: () => focusFade('clip-fade-in') },
    { id: 'clip.fadeOut', group: tr('Clip'), label: tr('Fade out selected clip'), run: () => focusFade('clip-fade-out') },
    ...NOTE_TOOLS.map((t) => ({
      id: `notes.${t.id}`,
      group: tr('Notes'),
      label: tr(t.label),
      run: () => {
        const event = new CustomEvent(NOTE_TOOL_EVENT, { detail: t.id, cancelable: true });
        if (window.dispatchEvent(event)) useHintStore.getState().setHint({ label: tr(t.label), shortcut: tr('Open a melody in the piano roll first'), tone: 'warn' });
      },
    })),
    ...Object.entries(ROLL_LABELS).map(([roll, label]) => ({
      id: `roll.${roll}`,
      group: tr('Notes'),
      label: tr(label),
      run: () => {
        s().setBottomTab('clip');
        // The editor may only just have opened
        setTimeout(() => {
          if (window.dispatchEvent(new CustomEvent(ROLL_EVENT, { detail: roll, cancelable: true }))) useHintStore.getState().setHint({ label: tr(label), shortcut: tr('Open a fitting Grid Clip first'), tone: 'warn' });
        });
      },
    })),
    ...([['loudness', 'Set loudness per step'], ['rolls', 'Set rolls per step']] as const).map(([mode, label]) => ({
      id: `steps.${mode}`,
      group: tr('Notes'),
      label: tr(label),
      run: () => {
        s().setBottomTab('clip');
        // The editor may only just have opened
        setTimeout(() => {
          if (window.dispatchEvent(new CustomEvent(STEP_EDIT_EVENT, { detail: mode, cancelable: true }))) useHintStore.getState().setHint({ label: tr(label), shortcut: tr('Open a drum Grid in the step sequencer first'), tone: 'warn' });
        });
      },
    })),
    {
      id: 'notes.strum',
      group: tr('Notes'),
      label: tr('Strum chords'),
      run: () => {
        s().setBottomTab('clip');
        setTimeout(() => {
          if (window.dispatchEvent(new CustomEvent(STRUM_EVENT, { cancelable: true }))) useHintStore.getState().setHint({ label: tr('Strum chords'), shortcut: tr('Open a melody in the piano roll first'), tone: 'warn' });
        });
      },
    },
    {
      id: 'notes.humanize',
      group: tr('Notes'),
      label: tr('Humanize loudness'),
      run: () => {
        s().setBottomTab('clip');
        setTimeout(() => {
          if (window.dispatchEvent(new CustomEvent(HUMANIZE_EVENT, { cancelable: true }))) useHintStore.getState().setHint({ label: tr('Humanize loudness'), shortcut: tr('Open a Grid Clip first'), tone: 'warn' });
        });
      },
    },
    {
      id: 'clip.removeFades',
      group: tr('Clip'),
      label: tr('Remove fades'),
      run: () => {
        const { selectedTrackId, selectedClipId, updateClip } = s();
        if (selectedClipId) updateClip(selectedTrackId, selectedClipId, { fadeInBars: undefined, fadeOutBars: undefined });
      },
    },
    {
      id: 'clip.copy',
      group: tr('Clip'),
      label: tr('Copy selected clip'),
      shortcut: 'Mod+C',
      // Text marked on the page keeps the browser's own copy
      when: () => selectedClipExists() && !window.getSelection()?.toString(),
      run: () => copyClip(s().selectedTrackId, s().selectedClipId!),
    },
    {
      id: 'clip.paste',
      group: tr('Clip'),
      label: tr('Paste clip'),
      shortcut: 'Mod+V',
      when: () => copiedClip() !== null,
      run: pasteAtCursor,
    },
    {
      id: 'bars.insert',
      group: tr('Bars'),
      label: tr('Insert empty bars at the selection or playhead'),
      run: () => editSelectedBars('insert'),
    },
    {
      id: 'bars.duplicate',
      group: tr('Bars'),
      label: tr('Duplicate the selected bars or the bar at the playhead'),
      run: () => editSelectedBars('duplicate'),
    },
    {
      id: 'bars.delete',
      group: tr('Bars'),
      label: tr('Delete the selected bars or the bar at the playhead'),
      run: () => editSelectedBars('delete'),
    },
    { id: 'section.add', group: tr('Sections'), label: tr('Add section at the playhead'), run: addSectionAtPlayhead },
    { id: 'section.next', group: tr('Sections'), label: tr('Go to next section'), run: goToNextSection },
    { id: 'section.prev', group: tr('Sections'), label: tr('Go to previous section'), run: goToPreviousSection },
    { id: 'section.rename', group: tr('Sections'), label: tr('Rename section at the playhead'), run: renameSectionAtPlayhead },
    { id: 'section.select', group: tr('Sections'), label: tr('Select the bars of the section at the playhead'), run: selectSectionBarsAtPlayhead },
    { id: 'section.remove', group: tr('Sections'), label: tr('Remove section at the playhead'), run: removeSectionAtPlayhead },
    {
      id: 'clip.delete',
      group: tr('Clip'),
      label: tr('Delete selected clip'),
      shortcut: 'Delete',
      evenIfHandled: true,
      run: () => {
        // A selected module or cable takes Del; only otherwise does it delete the clip
        if (document.querySelector('.react-flow__node.selected, .react-flow__edge.selected')) return;
        const { selectedTrackId, selectedClipId, deleteClip } = s();
        if (selectedClipId) deleteClip(selectedTrackId, selectedClipId);
      },
    },
    { id: 'project.save', group: tr('Project'), label: tr('Save project in this browser'), shortcut: 'Mod+S', run: () => saveCurrentProject() },
    {
      id: 'project.saveFile',
      group: tr('Project'),
      label: tr('Save project to file…'),
      shortcut: 'Mod+Shift+S',
      run: () => void saveProjectFile(useProjectStore.getState().project).catch((err) => console.error('[saveFile] could not save project', err)),
    },
    {
      id: 'project.openFile',
      group: tr('Project'),
      label: tr('Open project, MIDI file or Live Set…'),
      shortcut: 'Mod+O',
      run: () =>
        void openProjectFile()
          .then(async (result) => {
            if (!result) return;
            if ('error' in result) alert(trMessage(result.error));
            else if ('midi' in result) void importSong(result.midi);
            else if (await confirmCode(result.doc)) s().importProject(result.doc);
          })
          .catch((err) => console.error('[openFile] could not open project', err)),
    },
    {
      id: 'project.openLiveFolder',
      group: tr('Project'),
      label: tr('Open Live project folder…'),
      run: () =>
        void pickFolder()
          // An empty pick is the dialog being cancelled
          .then((files) => (files.length ? readLiveFolder(files, chooseLiveSet) : null))
          .then((result) => {
            if (!result) return;
            if ('error' in result) alert(trMessage(result.error));
            else if ('midi' in result) void importSong(result.midi);
          })
          .catch(() => console.error('[openLiveFolder] could not read the folder')),
    },
    { id: 'focus.patch', group: tr('Focus'), label: tr('Focus patcher'), shortcut: 'Alt+1', run: () => s().setBottomTab('patch') },
    { id: 'focus.clip', group: tr('Focus'), label: tr('Focus clip editor'), shortcut: 'Alt+2', run: () => s().setBottomTab('clip') },
    { id: 'focus.live', group: tr('Focus'), label: tr('Focus live launcher'), shortcut: 'Alt+3', run: () => s().setBottomTab('live') },
    { id: 'focus.mixer', group: tr('Focus'), label: tr('Toggle mixer'), shortcut: 'Alt+4', run: () => s().toggleMixer() },
    { id: 'focus.code', group: tr('Focus'), label: tr('Toggle Strudel code panel'), shortcut: 'Alt+5', run: () => s().toggleCodeInspector() },
    { id: 'view.meters', group: tr('View'), label: tr('Toggle MiniMeters'), shortcut: 'Alt+M', run: () => useViewStore.getState().toggleMiniMeters() },
    { id: 'view.browser', group: tr('View'), label: tr('Toggle browser dock'), shortcut: 'Alt+B', run: () => useViewStore.getState().toggleBrowser() },
    { id: 'view.ghost', group: tr('View'), label: tr('Toggle ghost notes in the piano roll'), shortcut: 'Alt+V', run: () => useViewStore.getState().toggleGhostNotes() },
    { id: 'view.fl.patch', group: tr('View'), label: tr('Show patcher'), shortcut: 'F5', run: () => s().setBottomTab('patch') },
    { id: 'view.fl.steps', group: tr('View'), label: tr('Show step sequencer / piano roll'), shortcut: 'F6', keys: ['F7'], run: () => s().setBottomTab('clip') },
    { id: 'view.fl.mixer', group: tr('View'), label: tr('Toggle mixer'), shortcut: 'F9', run: () => s().toggleMixer() },
    // Mod++ covers layouts with a separate plus key (e.g. German); Mod+= is the US key
    { id: 'timeline.zoomIn', group: tr('Timeline'), label: tr('Zoom in'), shortcut: 'Mod+=', keys: ['Mod++'], run: () => zoomTimeline('in') },
    { id: 'timeline.zoomOut', group: tr('Timeline'), label: tr('Zoom out'), shortcut: 'Mod+-', run: () => zoomTimeline('out') },
    { id: 'timeline.zoomReset', group: tr('Timeline'), label: tr('Reset zoom'), shortcut: 'Mod+0', run: () => zoomTimeline('reset') },
    { id: 'timeline.fit', group: tr('Timeline'), label: tr('Fit'), run: () => zoomTimeline('fit') },
    { id: 'timeline.bars', group: tr('Timeline'), label: tr('Set the number of bars'), run: () => setTimeout(() => document.querySelector<HTMLInputElement>('#bar-count-input')?.select()) },
    ...(Object.keys(NODE_TEMPLATES) as PatchNodeType[]).map((type) => ({
      id: `module.add.${type}`,
      group: tr('Module'),
      label: tr('Add {0}', tr(NODE_TEMPLATES[type].label)),
      run: () => {
        const { selectedTrackId, addNode, setBottomTab } = s();
        addNode(selectedTrackId, type);
        setBottomTab('patch');
      },
    })),
    { id: 'view.tooltips', group: tr('View'), label: tooltipsEnabled() ? tr('Turn hover tips off') : tr('Turn hover tips on'), run: () => setTooltips(!tooltipsEnabled()) },
    { id: 'export.stems', group: tr('Export'), label: tr('Export each Track as WAV (ZIP)'), run: () => void runExport('stems') },
    { id: 'export.midi', group: tr('Export'), label: tr('Export notes as MIDI'), run: () => void runExport('midi') },
    ...THEMES.map((t) => ({ id: `theme.${t.id}`, group: tr('View'), label: tr('Theme: {0}', tr(t.label)), run: () => applyTheme(t.id) })),
    { id: 'project.empty', group: tr('Project'), label: tr('New empty project'), run: () => s().newEmptyProject() },
    ...PRESET_PROJECTS.map((p) => ({
      id: `preset.${p.id}`,
      group: tr('Preset'),
      label: tr('Load {0}', p.name),
      run: () => s().loadPreset(p.id),
    })),
  ];
}

/** Global keyboard shortcuts plus a searchable command list (Ctrl/Cmd+K). */
export const CommandPalette: React.FC<CommandPaletteProps> = ({ isPlaying, onPlay, onStop }) => {
  const [open, setOpen] = useMenu();
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement | null>(null);

  const commands = useMemo(() => buildCommands({ isPlaying, onPlay, onStop }), [isPlaying, onPlay, onStop]);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (matchesShortcut(e, PALETTE_SHORTCUT)) {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      // defaultPrevented: a focused control (splitter, canvas) already used the key
      if (open || e.repeat || isTypingTarget(e.target)) return;
      const cmd = commands.find((c) =>
        [c.shortcut, ...(c.keys ?? [])].some((k) => k && matchesShortcut(e, k)),
      );
      if (!cmd || (e.defaultPrevented && !cmd.evenIfHandled) || cmd.when?.() === false) return;
      e.preventDefault();
      cmd.run();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commands, open]);

  useEffect(() => {
    const openPalette = () => setOpen(true);
    window.addEventListener(OPEN_PALETTE_EVENT, openPalette);
    return () => window.removeEventListener(OPEN_PALETTE_EVENT, openPalette);
  }, []);

  useEffect(() => {
    if (open) {
      setQuery('');
      setActive(0);
    }
  }, [open]);

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const runAt = (i: number) => {
    const cmd = results[i];
    if (!cmd) return;
    setOpen(false);
    cmd.run();
  };

  const onInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(a + 1, results.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(a - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      runAt(active);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] bg-black/50"
      onMouseDown={() => setOpen(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={tr('Command palette')}
        onMouseDown={(e) => e.stopPropagation()}
        className="w-[min(560px,92vw)] rounded-lg studio-chassis border border-transparent shadow-2xl overflow-hidden"
      >
        <div className="flex items-center gap-2 px-3 border-b border-transparent">
          <Search className="w-4 h-4 text-zinc-500 shrink-0" />
          <input
            autoFocus
            role="combobox"
            aria-expanded="true"
            aria-controls="command-palette-list"
            aria-activedescendant={results[active] ? `cmd-${results[active].id}` : undefined}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={onInputKeyDown}
            placeholder={tr('Type a command…')}
            className="flex-1 bg-transparent py-2.5 text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
        </div>
        <ul id="command-palette-list" role="listbox" ref={listRef} className="max-h-[50vh] overflow-y-auto py-1">
          {results.length === 0 && <li className="px-3 py-2 text-xs text-zinc-500">{tr('No matching commands')}</li>}
          {results.map((cmd, i) => (
            <li
              key={cmd.id}
              id={`cmd-${cmd.id}`}
              data-index={i}
              role="option"
              aria-selected={i === active}
              onMouseMove={() => setActive(i)}
              onClick={() => runAt(i)}
              className={`flex items-center gap-3 px-3 py-1.5 text-xs cursor-pointer ${
                i === active ? 'bg-amber-500/15 text-zinc-100' : 'text-zinc-300'
              }`}
            >
              <span className="w-16 shrink-0 text-[11px] text-zinc-400">{cmd.group}</span>
              <span className="flex-1 truncate">{cmd.label}</span>
              {cmd.shortcut && (
                <kbd className="studio-well border border-transparent rounded px-1.5 py-0.5 font-mono text-[11px] text-zinc-400">
                  {formatShortcut(cmd.shortcut)}
                </kbd>
              )}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};
