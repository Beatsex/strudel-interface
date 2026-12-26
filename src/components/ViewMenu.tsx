import React from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { LANGUAGES, setLanguage, tr, useLanguage } from '../i18n';
import { METER_PRESETS, parseMeterPreset, useViewStore } from '../store/useViewStore';
import { THEMES, applyTheme, parseTheme, useTheme } from '../theme';
import { setTooltips, useTooltips } from '../tooltips';
import { roomBelow, useDismiss, useMenu } from './useMenu';

const SELECT = 'min-w-0 studio-well border border-white/12 rounded px-1.5 py-1 text-xs text-zinc-200 cursor-pointer focus-visible:outline focus-visible:outline-amber-400';

/** Display settings that belong to this browser: docks, hints, theme and language. */
export const ViewMenu: React.FC = () => {
  const [open, setOpen] = useMenu();
  const ref = useDismiss<HTMLDivElement>(open, setOpen);
  const theme = useTheme();
  const language = useLanguage();
  const showTips = useTooltips();
  const { showBrowser, toggleBrowser, showMiniMeters, toggleMiniMeters, meterPreset, setMeterPreset } = useViewStore();

  const switches = [
    { label: tr('Browser'), about: tr('Browser dock: samples, presets and modules'), shortcut: tr('Alt+B'), on: showBrowser, toggle: toggleBrowser },
    { label: tr('Meters'), about: tr('MiniMeters: waveform, spectrum and stereo field of the master output'), shortcut: tr('Alt+M'), on: showMiniMeters, toggle: toggleMiniMeters },
    { label: tr('Hover tips'), about: tr('Show plain-language hints when you hover over a control'), on: showTips, toggle: () => setTooltips(!showTips) },
  ];

  return (
    <div ref={ref} className="relative flex items-center">
      <button
        id="view-menu-btn"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`flex items-center gap-1.5 px-2 py-0.5 rounded text-[11px] cursor-pointer focus-visible:outline focus-visible:outline-amber-400 ${
          open ? 'bg-white/10 text-amber-300' : 'text-zinc-400 hover:text-zinc-100'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        {tr('View')}
      </button>
      {open && (
        <div
          // Measured after layout: switching the meters here moves the menu
          ref={(el) => { if (el) el.style.maxHeight = `${roomBelow(ref.current)}px`; }}
          className="absolute right-0 top-8 z-50 w-64 overflow-y-auto rounded-lg studio-module p-2 flex flex-col gap-0.5 text-xs text-zinc-200 whitespace-nowrap"
        >
          {switches.map((s) => (
            <label key={s.label} title={s.about} className="flex items-center gap-2 px-2 py-1.5 rounded hover:bg-[var(--surface-3)] cursor-pointer">
              <input type="checkbox" checked={s.on} onChange={s.toggle} className="accent-amber-500 cursor-pointer" />
              {s.label}
              {s.shortcut && <kbd className="ml-auto font-mono text-[11px] text-zinc-400">{s.shortcut}</kbd>}
            </label>
          ))}
          <label className="flex items-center justify-between gap-2 px-2 py-1.5">
            {tr('Meter preset')}
            <select id="meter-preset-select" value={meterPreset} onChange={(e) => setMeterPreset(parseMeterPreset(e.target.value))} className={SELECT}>
              {METER_PRESETS.map((p) => (
                <option key={p.id} value={p.id} className="bg-[var(--surface-2)] text-zinc-200">{tr(p.label)}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 px-2 py-1.5">
            {tr('Theme')}
            <select id="theme-select" value={theme} onChange={(e) => applyTheme(parseTheme(e.target.value))} className={SELECT}>
              {THEMES.map((t) => (
                <option key={t.id} value={t.id} className="bg-[var(--surface-2)] text-zinc-200">{tr(t.label)}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 px-2 py-1.5">
            {tr('Language')}
            <select id="language-select" value={language} onChange={(e) => void setLanguage(e.target.value)} className={SELECT}>
              {LANGUAGES.map((l) => (
                <option key={l.id} value={l.id} lang={l.id} className="bg-[var(--surface-2)] text-zinc-200">{l.label}</option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
};
