import React from 'react';
import { useTrackTelemetry } from '../../engine/useTrackTelemetry';
import { useProjectStore } from '../../store/useProjectStore';

const ChannelMeter: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { level } = useTrackTelemetry(trackId);
  return (
    <div className="w-2.5 h-full bg-[#090c12] rounded-sm border border-[#222b3a] p-0.5 flex flex-col justify-end overflow-hidden">
      <div
        className="w-full rounded-xs transition-all duration-75"
        style={{
          height: `${Math.round(level * 100)}%`,
          background:
            level > 0.85
              ? 'linear-gradient(to top, #22d3ee, #fbbf24, #fb7185)'
              : `linear-gradient(to top, ${color}99, ${color})`,
        }}
      />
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
    <aside className="w-[270px] xl:w-[310px] shrink-0 bg-[#11151e] border-l border-[#1f2633] flex flex-col select-none">
      <div className="h-9 px-3 border-b border-[#1f2633] flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Track Mixer
        </span>
        <span className="text-[10px] font-mono text-emerald-400/90">
          LIVE REF
        </span>
      </div>

      <div className="flex-1 overflow-x-auto overflow-y-hidden p-2 flex items-stretch gap-2">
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
              className={`w-[68px] shrink-0 rounded-md border flex flex-col justify-between p-1.5 cursor-pointer transition-colors ${
                isSelected
                  ? 'bg-[#1a2232] border-cyan-500/45'
                  : 'bg-[#141925] border-[#222a3a] hover:border-[#323e55]'
              } ${isDimmed ? 'opacity-55' : ''}`}
            >
              {/* Channel top */}
              <div className="flex flex-col items-center gap-1">
                <div
                  className="w-full h-1 rounded-full"
                  style={{ backgroundColor: track.color }}
                />
                <div className="text-[10px] font-semibold text-slate-200 truncate w-full text-center">
                  {track.name}
                </div>
                <span className="text-[9px] font-mono text-slate-500">
                  ORB {track.orbit}
                </span>
              </div>

              {/* Pan control */}
              <div className="flex flex-col items-center gap-0.5 my-1">
                <span className="text-[9px] font-mono text-slate-400">{panLabel}</span>
                <input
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

              {/* Vertical Fader + Peak Meter */}
              <div className="flex-1 min-h-[100px] flex items-center justify-center gap-2 py-1">
                <div className="h-full flex items-center justify-center w-6">
                  <input
                    type="range"
                    min={0}
                    max={1.4}
                    step={0.01}
                    value={track.mixer.gain}
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) =>
                      updateTrackMixer(track.id, { gain: Number(e.target.value) })
                    }
                    style={{
                      writingMode: 'vertical-lr',
                      direction: 'rtl',
                    }}
                    className="h-full w-4 accent-cyan-400 cursor-pointer"
                  />
                </div>

                <ChannelMeter trackId={track.id} color={track.color} />
              </div>

              {/* Gain readout & Mute/Solo */}
              <div className="flex flex-col gap-1 items-center">
                <span className="text-[9px] font-mono text-slate-300 tabular-nums">
                  {Math.round(track.mixer.gain * 100)}%
                </span>
                <div className="grid grid-cols-2 gap-1 w-full">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrackMixer(track.id, { muted: !track.mixer.muted });
                    }}
                    className={`py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                      track.mixer.muted
                        ? 'bg-amber-500/30 text-amber-200 border border-amber-400/50'
                        : 'bg-[#1d2536] text-slate-400 border border-[#2b354b]'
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
                    className={`py-0.5 rounded text-[9px] font-bold cursor-pointer ${
                      track.mixer.solo
                        ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50'
                        : 'bg-[#1d2536] text-slate-400 border border-[#2b354b]'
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
