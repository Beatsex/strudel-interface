import React, { useState } from 'react';
import { FileAudio, Loader2 } from 'lucide-react';
import { liveParams } from '../../engine/liveParams';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import type { TrackOutputTarget } from '../../types/project';
import { HYDRA_EFFECTS, HYDRA_SKETCHES, addHydraEffect } from './hydraHelper';
import { PatternVisualizer } from './PatternVisualizer';
import { tr, trNodes } from '../../i18n';

interface OutputPanelProps {
  isPlaying: boolean;
  runtimeCode: string;
  loopLength: number;
}

const inputClass =
  'studio-well border border-transparent rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70';

const Toggle: React.FC<{ label: string; hint: string; checked: boolean; onChange: (v: boolean) => void }> = ({
  label,
  hint,
  checked,
  onChange,
}) => (
  <label className="flex items-start gap-2 text-[11px] text-zinc-200 cursor-pointer">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5" />
    <span className="flex flex-col">
      <span>{label}</span>
      <span className="text-[10px] text-zinc-500 leading-snug">{hint}</span>
    </span>
  </label>
);

/** Visual feedback, WAV render, and where each track's events go (audio, WebMIDI, OSC, Hydra). */
export const OutputPanel: React.FC<OutputPanelProps> = ({ isPlaying, runtimeCode, loopLength }) => {
  const project = useProjectStore((s) => s.project);
  const updateProjectOptions = useProjectStore((s) => s.updateProjectOptions);
  const updateTrackOutput = useProjectStore((s) => s.updateTrackOutput);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExportWav = async () => {
    setExporting(true);
    setExportError(null);
    try {
      liveParams.syncFromProject(project);
      const slug = project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'strudel-interface';
      await strudelEngine.exportWav(runtimeCode, project.bpm, project.beatsPerCycle, loopLength, slug);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : String(err));
    } finally {
      setExporting(false);
    }
  };

  const handleMultiChannel = (enabled: boolean) => {
    strudelEngine.setMultiChannelOrbits(enabled);
    updateProjectOptions({ multiChannelOrbits: enabled });
  };

  const hasMidi = project.tracks.some((t) => t.output?.target === 'midi');
  const hasOsc = project.tracks.some((t) => t.output?.target === 'osc');

  return (
    <div className="flex flex-col gap-3 p-3 text-xs">
      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold text-zinc-200">{tr('Visuals')}</h3>
        <PatternVisualizer
          isPlaying={isPlaying}
          trackIds={project.tracks.map((t) => t.id)}
          hydraCode={project.hydraCode ?? ''}
        />
        <Toggle
          label={tr('Add visuals to the strudel.cc export')}
          hint={tr('Puts ._punchcard() under every track in the exported code.')}
          checked={Boolean(project.exportVisuals)}
          onChange={(v) => updateProjectOptions({ exportVisuals: v })}
        />
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold text-zinc-200">{tr('Render')}</h3>
        <button
          type="button"
          onClick={() => void handleExportWav()}
          disabled={exporting}
          className="studio-btn self-start flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-medium text-zinc-100 cursor-pointer disabled:opacity-50"
        >
          {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FileAudio className="w-3.5 h-3.5" />}
          <span>{exporting ? tr('Rendering…') : tr('Export WAV ({0} bars)', loopLength)}</span>
        </button>
        <span className="text-[10px] text-zinc-500 leading-snug">
          {tr('Renders the loop range offline. Playback stops while it renders. MIDI and OSC tracks are not in the file.')}
        </span>
        {exportError && <span className="text-[10px] text-rose-300">{exportError}</span>}
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold text-zinc-200">{tr('Track outputs')}</h3>
        {project.tracks.map((track) => {
          const out = track.output ?? { target: 'audio' as TrackOutputTarget };
          return (
            <div key={track.id} className="flex flex-wrap items-center gap-1.5">
              <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: track.color }} />
              <span className="w-20 truncate text-[11px] text-zinc-200">{track.name}</span>
              <select
                aria-label={tr('{0} output', track.name)}
                value={out.target}
                onChange={(e) => updateTrackOutput(track.id, { target: e.target.value as TrackOutputTarget })}
                className={inputClass}
              >
                <option value="audio" className="bg-[var(--surface-2)]">{tr('Audio')}</option>
                <option value="midi" className="bg-[var(--surface-2)]">{tr('MIDI')}</option>
                <option value="osc" className="bg-[var(--surface-2)]">{tr('OSC')}</option>
              </select>
              {out.target === 'midi' && (
                <>
                  <input
                    aria-label={tr('{0} MIDI port', track.name)}
                    type="text"
                    value={out.midiPort ?? ''}
                    onChange={(e) => updateTrackOutput(track.id, { midiPort: e.target.value })}
                    placeholder={tr('first port')}
                    className={`${inputClass} w-24`}
                  />
                  <input
                    aria-label={tr('{0} MIDI channel', track.name)}
                    type="number"
                    min={1}
                    max={16}
                    value={out.midiChannel ?? 1}
                    onChange={(e) => updateTrackOutput(track.id, { midiChannel: Number(e.target.value) || 1 })}
                    className={`${inputClass} w-12`}
                  />
                </>
              )}
            </div>
          );
        })}
        {hasMidi && (
          <span className="text-[10px] text-zinc-500 leading-snug">
            {tr('WebMIDI works in Chrome and Edge, not in Safari or on iOS. The browser asks for MIDI access on Play.')}
          </span>
        )}
        {hasOsc && (
          <span className="text-[10px] text-zinc-500 leading-snug">
            {tr('OSC needs SuperCollider with SuperDirt and Strudel\'s local OSC bridge (`pnpm run osc` in the Strudel repo).')}
          </span>
        )}
        <Toggle
          label={tr('Multi-channel orbits')}
          hint={tr('Orbit N plays on output channels 2N-1 and 2N, for routing tracks into a DAW via an audio interface.')}
          checked={Boolean(project.multiChannelOrbits)}
          onChange={handleMultiChannel}
        />
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold text-zinc-200">{tr('Hydra visuals')}</h3>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label={tr('Start from a Hydra sketch')}
            title={tr('Replaces the code below; Ctrl+Z brings it back')}
            value=""
            onChange={(e) => updateProjectOptions({ hydraCode: HYDRA_SKETCHES[Number(e.target.value)].code })}
            className={`${inputClass} min-h-6 w-28 cursor-pointer`}
          >
            <option value="" disabled>{tr('Start from…')}</option>
            {HYDRA_SKETCHES.map((sketch, i) => (
              <option key={sketch.label} value={i} className="bg-[var(--surface-2)]">{tr(sketch.label)}</option>
            ))}
          </select>
          <select
            aria-label={tr('Add a Hydra effect')}
            title={tr('Adds the effect before .out()')}
            value=""
            onChange={(e) => updateProjectOptions({ hydraCode: addHydraEffect(project.hydraCode ?? '', e.target.value) })}
            className={`${inputClass} min-h-6 w-28 cursor-pointer`}
          >
            <option value="" disabled>{tr('+ Effect')}</option>
            {Object.entries(HYDRA_EFFECTS).map(([group, effects]) => (
              <optgroup key={group} label={tr(group)}>
                {effects.map((effect) => (
                  <option key={effect} value={effect} className="bg-[var(--surface-2)]">{effect}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </div>
        <textarea
          rows={6}
          aria-label={tr('Hydra code')}
          value={project.hydraCode ?? ''}
          onChange={(e) => updateProjectOptions({ hydraCode: e.target.value })}
          spellCheck={false}
          placeholder={tr('osc(10, 0.1, () => a.fft[0] * 4).kaleid(4).out()')}
          className="w-full studio-well border border-white/12 rounded p-1.5 font-mono text-[10px] leading-relaxed text-amber-200 focus:outline-none focus:border-amber-400/70 resize-y"
        />
        <span className="text-[10px] text-zinc-500 leading-snug">
          {trNodes(
            'Pick Hydra under Visuals to watch it. {0} steps through values in time with the music; {1} to {2} follow the music from bass to highs. On strudel.cc they listen through the microphone. Hydra loads from unpkg.com.',
            <code>H(&quot;1 2 4&quot;)</code>,
            <code>a.fft[0]</code>,
            <code>a.fft[3]</code>,
          )}
        </span>
      </section>
    </div>
  );
};
