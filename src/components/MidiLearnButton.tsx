import React, { useEffect, useRef, useState } from 'react';
import { Cable } from 'lucide-react';
import {
  applyCcToControl,
  assign,
  ccKey,
  listenToMidi,
  loadMap,
  parseCc,
  saveMap,
  unassign,
  type MidiMap,
} from '../engine/midiLearn';
import { tr } from '../i18n';

/**
 * Transport button for MIDI learn. Learn mode: click a fader/knob, then turn a hardware knob.
 * Delete unmaps the selected control, Esc leaves learn mode.
 */
export const MidiLearnButton: React.FC = () => {
  const [map, setMap] = useState<MidiMap>(loadMap);
  const [learning, setLearning] = useState(false);
  const [armed, setArmed] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the MIDI callback outlives renders, so it reads the latest state through a ref
  const live = useRef({ map, learning, armed });
  live.current = { map, learning, armed };
  const stopRef = useRef<(() => void) | null>(null);

  const updateMap = (next: MidiMap) => {
    setMap(next);
    saveMap(next);
  };

  const startListening = async () => {
    if (stopRef.current) return true;
    if (!navigator.requestMIDIAccess) {
      setError(tr('This browser has no WebMIDI (use Chrome or Edge)'));
      return false;
    }
    try {
      stopRef.current = await listenToMidi((data) => {
        const msg = parseCc(data);
        if (!msg) return;
        const { map: m, learning: l, armed: a } = live.current;
        if (l && a) {
          updateMap(assign(m, ccKey(msg), a));
          setArmed(null);
          return;
        }
        const target = m[ccKey(msg)];
        if (target) applyCcToControl(target, msg.value);
      });
      setListening(true);
      setError(null);
      return true;
    } catch (err) {
      // The desktop bridge rejects with the backend's message (e.g. no ALSA sequencer); a browser with a denied prompt gives none
      setError(typeof err === 'string' && err ? tr('MIDI unavailable: {0}', err) : tr('MIDI access was denied'));
      return false;
    }
  };

  // saved mappings work right away; the browser remembers the MIDI permission
  useEffect(() => {
    if (Object.keys(map).length) void startListening();
    return () => stopRef.current?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!learning) return;
    const onPointerDown = (e: PointerEvent) => {
      const el = (e.target as Element | null)?.closest?.('input[data-midi-id], [data-midi-knob]');
      if (el) setArmed(el.getAttribute('data-midi-id') ?? el.getAttribute('data-midi-knob'));
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLearning(false);
        setArmed(null);
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && live.current.armed) {
        e.preventDefault();
        updateMap(unassign(live.current.map, live.current.armed));
        setArmed(null);
      }
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [learning]);

  const toggle = async () => {
    if (learning) {
      setLearning(false);
      setArmed(null);
    } else if (await startListening()) {
      setLearning(true);
    }
  };

  const sel = (id: string) => `input[data-midi-id="${CSS.escape(id)}"],[data-midi-knob="${CSS.escape(id)}"]`;
  const outlines = learning
    ? [
        'input[data-midi-id],[data-midi-knob]{outline:1px dashed rgba(251,191,36,.45);outline-offset:2px}',
        ...Object.values(map).map((id) => `${sel(id)}{outline:1px solid #34d399}`),
        armed ? `${sel(armed)}{outline:2px solid #fbbf24}` : '',
      ].join('\n')
    : '';

  const count = Object.keys(map).length;
  const title =
    error ??
    (learning
      ? armed
        ? tr('Turn a knob on your controller (Delete unmaps, Esc exits)')
        : tr('Click a fader or module knob to map it (Esc exits)')
      : tr('MIDI learn: map controller knobs to faders and knobs') + (count ? tr(' ({0} mapped)', count) : ''));

  return (
    <>
      {outlines && <style>{outlines}</style>}
      <button
        id="midi-learn-btn"
        type="button"
        onClick={toggle}
        aria-pressed={learning}
        title={title}
        className={`flex items-center gap-1.5 px-1.5 min-[1500px]:px-2.5 py-1 rounded text-xs font-medium border transition-colors cursor-pointer ${
          learning
            ? 'bg-amber-500/20 text-amber-200 border-amber-400/40'
            : error
              ? 'studio-btn text-rose-400'
              : 'studio-btn text-zinc-400 hover:text-zinc-100'
        }`}
      >
        <Cable className="w-3.5 h-3.5" />
        <span className="hidden min-[1500px]:inline">{learning ? (armed ? tr('Turn knob') : tr('Learn')) : tr('MIDI')}</span>
        {listening && count > 0 && !learning && (
          <span className="hidden min-[1500px]:inline text-[11px] font-mono text-emerald-400 tabular-nums">{count}</span>
        )}
      </button>
    </>
  );
};
