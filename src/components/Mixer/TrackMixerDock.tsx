import React from 'react';
import { formatMeterDb, meterUnit } from '../../engine/meterMath';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTrackLevel } from '../../engine/useTrackTelemetry';
import { useProjectStore } from '../../store/useProjectStore';
import { faderToGain, formatDb, gainToFader } from '../../engine/units';
import { tr } from '../../i18n';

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

      <div className="[--slider-track:var(--surface-well)] flex-1 overflow-x-auto overflow-y-hidden p-2 flex items-stretch gap-2">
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
                  {/* Tick marks at real fader positions for +6, 0 (unity), -6, -12, -24 and -48 dB */}
                  <div className="absolute inset-y-2 left-0 pointer-events-none opacity-50" aria-hidden="true">
                    {DB_TICKS.map((db) => (
                      <span
                        key={db}
                        className={`absolute left-0 block h-px ${db === 0 ? 'w-2 bg-amber-400' : 'w-1 bg-zinc-400'}`}
                        style={{ top: `${(1 - gainToFader(10 ** (db / 20))) * 100}%` }}
                      />
                    ))}
                  </div>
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
    </aside>
  );
};
