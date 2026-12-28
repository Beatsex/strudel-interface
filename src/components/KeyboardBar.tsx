import React, { useEffect } from 'react';
import { Circle, Piano } from 'lucide-react';
import { isTypingTarget } from '../commands';
import { tr } from '../i18n';
import { computerKey, toggleKeyboard, toggleNoteRecording, useKeyboardStore } from '../store/useKeyboardStore';
import { detectTrackGridKind } from '../types/project';
import { useProjectStore } from '../store/useProjectStore';

/** The button that lets the keys play the selected Track. */
export const KeyboardButton: React.FC = () => {
  const on = useKeyboardStore((s) => s.on);

  useEffect(() => {
    if (!on) return;
    // Before the shortcuts and the editors: while the keyboard is on, these keys are notes
    const onKey = (down: boolean) => (e: KeyboardEvent) => {
      if (down && (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || isTypingTarget(e.target))) return;
      if (down && e.repeat) return e.code === 'KeyZ' || e.code === 'KeyX' ? undefined : e.stopPropagation();
      if (!computerKey(e.code, down)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const keyDown = onKey(true);
    const keyUp = onKey(false);
    const blur = () => ['KeyA', 'KeyW', 'KeyS', 'KeyE', 'KeyD', 'KeyF', 'KeyT', 'KeyG', 'KeyY', 'KeyH', 'KeyU', 'KeyJ', 'KeyK', 'KeyO', 'KeyL'].forEach((code) => computerKey(code, false));
    window.addEventListener('keydown', keyDown, true);
    window.addEventListener('keyup', keyUp, true);
    window.addEventListener('blur', blur);
    return () => {
      window.removeEventListener('keydown', keyDown, true);
      window.removeEventListener('keyup', keyUp, true);
      window.removeEventListener('blur', blur);
    };
  }, [on]);

  return (
    <button
      id="keyboard-btn"
      type="button"
      aria-pressed={on}
      aria-label={tr('Play with the keyboard')}
      title={tr('Play the selected Track with the computer or a MIDI keyboard, and record it (Shift+K)')}
      onClick={(e) => {
        toggleKeyboard();
        // So that the keys play at once
        e.currentTarget.blur();
      }}
      className={`flex items-center px-2 cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${on ? 'text-amber-300 bg-white/10' : 'text-zinc-400 hover:text-zinc-100'}`}
    >
      <Piano className="w-3.5 h-3.5" />
    </button>
  );
};

/** Record, metronome and octave, shown while the keyboard is on. */
export const KeyboardBar: React.FC<{ onPlay: () => void }> = ({ onPlay }) => {
  const { on, record, metronome, countIn, octave } = useKeyboardStore();
  const track = useProjectStore((s) => s.project.tracks.find((t) => t.id === s.selectedTrackId));
  if (!on) return null;
  const drums = track && detectTrackGridKind(track) === 'drums';
  const check = (label: string, checked: boolean, key: 'metronome' | 'countIn') => (
    <label className="flex items-center gap-1 cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => {
          useKeyboardStore.setState({ [key]: e.target.checked });
          e.target.blur(); // a focused box would count as typing, and the keys would be silent
        }} className="accent-amber-500 cursor-pointer" />
      {label}
    </label>
  );
  return (
    <div role="group" aria-label={tr('Play with the keyboard')} className="shrink-0 px-3 py-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-zinc-300 bg-[var(--surface-1)]">
      <button
        id="record-notes-btn"
        type="button"
        aria-pressed={record !== 'off'}
        onClick={(e) => {
          toggleNoteRecording(onPlay);
          e.currentTarget.blur();
        }}
        className={`flex items-center gap-1.5 px-2 py-0.5 rounded border font-semibold cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
          record === 'off' ? 'border-white/12 text-zinc-200' : 'border-rose-500/50 bg-rose-500/20 text-rose-200'
        }`}
      >
        <Circle className={`w-2.5 h-2.5 text-rose-500 ${record === 'off' ? '' : 'fill-current motion-safe:animate-pulse'}`} />
        {record === 'countin' ? tr('Counting in…') : tr('Record notes')}
      </button>
      {check(tr('Metronome'), metronome, 'metronome')}
      {check(tr('Count-in'), countIn, 'countIn')}
      <span className="text-zinc-400">
        {drums ? tr('{0}: A S D F G are kick, snare, hats and clap', track.name) : tr('{0}: keys A to L, octave {1} (Z and X change it)', track?.name ?? '', octave)}
      </span>
    </div>
  );
};
