import React, { useEffect, useState } from 'react';
import { formatMeterDb, meterUnit } from '../../engine/meterMath';
import { MASTER_ID, strudelEngine } from '../../engine/strudelEngine';
import { useTrackLevel } from '../../engine/useTrackTelemetry';
import { useProjectStore } from '../../store/useProjectStore';
import { faderToGain, formatDb, formatSeconds, gainToFader } from '../../engine/units';
import { tr } from '../../i18n';
import { DEFAULT_MASTER, MASTER_RANGES, masterOf, type MasterSettings } from '../../types/project';
import { Knob } from '../ui/Knob';

const DB_TICKS = [6, 0, -6, -12, -24, -48];

const METER_TICKS = [0, -12, -24, -36, -48];

/** Left and right peak level on an even dB scale, with the highest peak so far on top. */
const ChannelMeter: React.FC<{ trackId: string; trackName: string; color: string }> = ({ trackId, trackName, color }) => {
  const { l, r, peak } = useTrackLevel(trackId);
  return (
    <div className="h-full flex flex-col items-center gap-1">
      <button
        type="button"
        title={tr('Highest peak in dBFS since Play; click to reset')}
        aria-label={tr('{0} highest peak {1} dB, click to reset', trackName, formatMeterDb(peak))}
        onClick={(e) => {
          e.stopPropagation();
          strudelEngine.resetPeak(trackId);
        }}
        className={`w-9 rounded-sm text-[10px] font-mono tabular-nums cursor-pointer ${
          peak >= 0 ? 'bg-red-500 text-white' : 'studio-well text-zinc-300'
        }`}
      >
        {formatMeterDb(peak)}
      </button>
      <div className="flex-1 min-h-0 flex gap-1" aria-hidden="true">
        <div className="flex gap-px studio-well rounded-sm overflow-hidden">
          {[l, r].map((db, i) => (
            <div key={i} className="relative w-1.5 h-full">
              <div
                className="absolute inset-x-0 bottom-0"
                style={{ height: `${meterUnit(db) * 100}%`, backgroundColor: db >= 0 ? '#f87171' : color }}
              />
            </div>
          ))}
        </div>
        <div className="relative w-4 text-[8px] leading-none font-mono text-zinc-400">
          {METER_TICKS.map((db) => (
            <span key={db} className="absolute left-0 -translate-y-1/2" style={{ top: `${(1 - meterUnit(db)) * 100}%` }}>
              {Math.abs(db)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Marks at the real fader positions for +6, 0 (unity), -6, -12, -24 and -48 dB. */
const FaderTicks: React.FC = () => (
  <div className="absolute inset-y-2 left-0 pointer-events-none opacity-50" aria-hidden="true">
    {DB_TICKS.map((db) => (
      <span
        key={db}
        className={`absolute left-0 block h-px ${db === 0 ? 'w-2 bg-amber-400' : 'w-1 bg-zinc-400'}`}
        style={{ top: `${(1 - gainToFader(10 ** (db / 20))) * 100}%` }}
      />
    ))}
  </div>
);

/** How far the limiter turns down, growing from the top. */
const LimiterMeter: React.FC = () => {
  const [db, setDb] = useState(0);
  useEffect(() => strudelEngine.subscribeTelemetry(() => setDb(Math.round(strudelEngine.limiterDb() * 10) / 10)), []);
  return (
    <div className="flex flex-col gap-0.5" title={tr('How far the limiter turns the mix down')}>
      <div className="h-1.5 studio-well rounded-sm overflow-hidden" aria-hidden="true">
        <div className="h-full bg-amber-400" style={{ width: `${Math.min(1, -db / 12) * 100}%` }} />
      </div>
      <span className="text-[10px] font-mono text-zinc-300 tabular-nums text-center">{formatDb(10 ** (db / 20))}</span>
    </div>
  );
};

const db1 = (v: number) => `${v.toFixed(1).replace('-', '−')} dB`;

/** Whether the master's knobs are open is a per-browser preference, like the panel sizes. */
const MASTER_OPEN_KEY = 'patchcycle.masterOpen';

/**
 * What the whole mix runs through last, in signal order: soft clip, width, fader, limiter.
 * Folded it is as wide as a channel, so the Tracks keep their room; the limiter's switch always shows.
 */
const MasterStrip: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const updateMaster = useProjectStore((s) => s.updateMaster);
  const master = masterOf(project);
  // With an output pair per Orbit the mix never comes together, so only the fader works
  const off = Boolean(project.multiChannelOrbits);
  const [open, setOpen] = useState(() => localStorage.getItem(MASTER_OPEN_KEY) === '1');
  const toggleOpen = () => {
    localStorage.setItem(MASTER_OPEN_KEY, open ? '0' : '1');
    setOpen(!open);
  };
  // Folded away, a changed sound must still be noticeable
  const shaped = !off && (master.clip || master.width !== DEFAULT_MASTER.width);

  const knob = (key: keyof typeof MASTER_RANGES, label: string, format: (v: number) => string, step: number, disabled = off) => (
    <div className={`flex flex-col items-center ${disabled ? 'opacity-50' : ''}`}>
      <Knob
        label={label}
        value={master[key]}
        min={MASTER_RANGES[key][0]}
        max={MASTER_RANGES[key][1]}
        step={step}
        defaultValue={DEFAULT_MASTER[key]}
        format={format}
        disabled={disabled}
        midiId={`master:${key}`}
        onChange={(v) => updateMaster({ [key]: v })}
      />
      <span className="text-[10px] text-zinc-400 leading-tight">{label}</span>
      <span className="text-[10px] font-mono text-zinc-300 tabular-nums leading-tight">{format(master[key])}</span>
    </div>
  );
  const toggle = (key: 'clip' | 'limit', label: string, title: string) => (
    <button
      type="button"
      aria-pressed={master[key]}
      title={title}
      disabled={off}
      onClick={() => updateMaster({ [key]: !master[key] } as Partial<MasterSettings>)}
      className={`col-span-2 w-full py-0.5 rounded text-[10px] font-semibold transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-default ${
        master[key] ? 'bg-amber-500 text-zinc-950 border border-amber-300/60' : 'studio-btn text-zinc-400 hover:text-zinc-100'
      }`}
    >
      {label}
    </button>
  );

  return (
    <section
      aria-label={tr('Master')}
      title={off ? tr('Each Orbit has its own outputs, so only the master fader works') : undefined}
      className="shrink-0 m-2 ml-0 p-1.5 rounded-md bg-[var(--surface-2)] flex gap-1.5 [--slider-track:var(--surface-well)]"
    >
      {/* Stays mounted while folded: MIDI learn moves the knobs through the page */}
      <div id="master-knobs" className={`w-[92px] shrink-0 min-h-0 overflow-y-auto grid-cols-2 gap-x-1 gap-y-2 content-start ${open ? 'grid' : 'hidden'}`}>
        {toggle('clip', tr('Soft clip'), tr('Soft clipper: rounds off peaks and adds warmth'))}
        {knob('drive', tr('Drive'), db1, 0.5, off || !master.clip)}
        {knob('width', tr('Width'), (v) => `${Math.round(v * 100)}%`, 0.05)}
        {knob('ceiling', tr('Ceiling'), db1, 0.1, off || !master.limit)}
        {knob('release', tr('Release'), formatSeconds, 0.01, off || !master.limit)}
      </div>
      <div className="w-[72px] shrink-0 flex flex-col items-center gap-1">
        <span className="text-[10px] font-semibold text-zinc-100">{tr('Master')}</span>
        <button
          type="button"
          aria-expanded={open}
          aria-controls="master-knobs"
          title={tr('Show or hide soft clipper, stereo width and limiter settings')}
          onClick={toggleOpen}
          className={`w-full py-0.5 rounded text-[10px] font-semibold cursor-pointer studio-btn ${shaped ? 'text-amber-400' : 'text-zinc-400 hover:text-zinc-100'}`}
        >
          {open ? tr('Less') : tr('More')}
        </button>
        <div className="flex-1 min-h-[110px] flex items-center justify-center gap-1 py-1.5">
          <div className="h-full flex items-center justify-center relative">
            <FaderTicks />
            <input
              aria-label={tr('{0} gain', tr('Master'))}
              data-midi-id="master:gain"
              type="range"
              min={0}
              max={1}
              step={0.005}
              value={gainToFader(master.gain)}
              aria-valuetext={formatDb(master.gain)}
              onDoubleClick={() => updateMaster({ gain: 1 })}
              onChange={(e) => updateMaster({ gain: faderToGain(Number(e.target.value)) })}
              className="studio-fader"
            />
          </div>
          <ChannelMeter trackId={MASTER_ID} trackName={tr('Master')} color="#fbbf24" />
        </div>
        <span className="text-[10px] font-mono text-zinc-300 tabular-nums">{formatDb(master.gain)}</span>
        <div className="w-full flex flex-col gap-1">
          {toggle('limit', tr('Limiter'), tr('Limiter: nothing gets louder than the ceiling'))}
          <LimiterMeter />
        </div>
      </div>
    </section>
  );
};

export const TrackMixerDock: React.FC = () => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectTrack = useProjectStore((s) => s.selectTrack);
  const updateTrackMixer = useProjectStore((s) => s.updateTrackMixer);

  const hasSolo = project.tracks.some((t) => t.mixer.solo);

  return (
    <aside
      aria-label={tr('Track Mixer')}
      className="flex-1 min-w-0 studio-chassis flex flex-col select-none"
    >
      <div className="h-9 px-3 border-b border-transparent flex items-center justify-between">
        <span className="text-[11px] font-semibold text-zinc-300">
          {tr('Mixer')}
        </span>
      </div>

      <div className="flex-1 min-h-0 flex">
      <div className="[--slider-track:var(--surface-well)] flex-1 min-w-0 overflow-x-auto overflow-y-hidden p-2 flex items-stretch gap-2">
        {project.tracks.map((track) => {
          const isSelected = track.id === selectedTrackId;
          const isDimmed = hasSolo ? !track.mixer.solo : track.mixer.muted;
          const panLabel =
            Math.abs(track.mixer.pan - 0.5) < 0.04
              ? 'C'
              : track.mixer.pan < 0.5
                ? `L${Math.round((0.5 - track.mixer.pan) * 200)}`
                : `R${Math.round((track.mixer.pan - 0.5) * 200)}`;

          return (
            <div
              key={track.id}
              onClick={() => selectTrack(track.id)}
              className={`w-[84px] shrink-0 rounded-md flex flex-col justify-between p-1.5 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[var(--surface-3)]'
                  : 'bg-[var(--surface-2)] hover:bg-[var(--surface-3)]'
              } ${isDimmed ? 'opacity-50' : ''}`}
            >
              {/* Channel top */}
              <div className="flex flex-col items-center gap-1">
                <div
                  className="w-full h-[3px] rounded-full"
                  style={{ backgroundColor: track.color }}
                />
                <div className="text-[10px] font-semibold text-zinc-100 truncate w-full text-center">
                  {track.name}
                </div>
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">
                  {tr('Orbit')} {track.orbit}
                </span>
              </div>

              {/* Pan control */}
              <div className="flex flex-col items-center gap-0.5 my-1">
                <span className="text-[10px] font-mono text-zinc-400 tabular-nums">{panLabel}</span>
                <input
                  aria-label={tr('{0} pan', track.name)}
                  data-midi-id={`mixer:${track.id}:pan`}
                  type="range"
                  min={0}
                  max={1}
                  step={0.02}
                  value={track.mixer.pan}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) =>
                    updateTrackMixer(track.id, { pan: Number(e.target.value) })
                  }
                  className="studio-slider w-full"
                />
              </div>

              {/* Machined Vertical Fader + Scale Ticks + Peak Meter */}
              <div className="flex-1 min-h-[110px] flex items-center justify-center gap-1.5 py-1.5">
                <div className="h-full flex items-center justify-center relative">
                  <FaderTicks />
                  <input
                    aria-label={tr('{0} gain', track.name)}
                    data-midi-id={`mixer:${track.id}:gain`}
                    type="range"
                    min={0}
                    max={1}
                    step={0.005}
                    value={gainToFader(track.mixer.gain)}
                    aria-valuetext={formatDb(track.mixer.gain)}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateTrackMixer(track.id, { gain: faderToGain(Number(e.target.value)) })
                    }
                    className="studio-fader"
                  />
                </div>

                <ChannelMeter trackId={track.id} trackName={track.name} color={track.color} />
              </div>

              {/* Gain readout & Mute/Solo */}
              <div className="flex flex-col gap-1 items-center">
                <span className="text-[10px] font-mono text-zinc-300 tabular-nums">
                  {formatDb(track.mixer.gain)}
                </span>
                <div className="grid grid-cols-2 gap-1 w-full">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrackMixer(track.id, { muted: !track.mixer.muted });
                    }}
                    title={tr('Mute track')}
                    aria-label={`${tr('Mute track')}: ${track.name}`}
                    aria-pressed={track.mixer.muted}
                    className={`py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.muted
                        ? 'bg-amber-500 text-zinc-950 border border-amber-300/60'
                        : 'studio-btn text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrackMixer(track.id, { solo: !track.mixer.solo });
                    }}
                    title={tr('Solo track')}
                    aria-label={`${tr('Solo track')}: ${track.name}`}
                    aria-pressed={track.mixer.solo}
                    className={`py-0.5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.solo
                        ? 'bg-sky-400 text-zinc-950 border border-sky-200/60'
                        : 'studio-btn text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    S
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <MasterStrip />
      </div>
    </aside>
  );
};
