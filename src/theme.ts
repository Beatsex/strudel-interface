import { useSyncExternalStore } from 'react';

/** UI colour themes. Names are our own; Studio Grey and Night Steel take their cues from common DAW looks. */
export const THEMES = [
  { id: 'graphite', label: 'Graphite' },
  { id: 'studio', label: 'Studio Grey' },
  { id: 'steel', label: 'Night Steel' },
  { id: 'vellum', label: 'Vellum (light)' },
  { id: 'panel', label: 'Patch Panel' },
  { id: 'aero', label: 'Frutiger Aero' },
  { id: 'aero-night', label: 'Frutiger Aero Dark' },
] as const;
export type ThemeId = (typeof THEMES)[number]['id'];

const THEME_KEY = 'patchcycle.theme';
const CHANGE_EVENT = 'patchcycle:themechange';

/** Anything that isn't a known theme id falls back to the default. */
export function parseTheme(raw: unknown): ThemeId {
  return THEMES.some((t) => t.id === raw) ? (raw as ThemeId) : 'graphite';
}

export function getTheme(): ThemeId {
  return parseTheme(document.documentElement.dataset.theme);
}

/** Set the theme on <html data-theme> (CSS variables do the rest) and remember it in this browser. */
export function applyTheme(id: ThemeId): void {
  document.documentElement.dataset.theme = id;
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    // storage blocked (private mode): the theme still applies for this visit
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/** Apply the remembered theme; call before the first render to avoid a flash. */
export function restoreTheme(): void {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(THEME_KEY);
  } catch {
    // storage blocked: default theme
  }
  document.documentElement.dataset.theme = parseTheme(stored);
}

export function useTheme(): ThemeId {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(CHANGE_EVENT, cb);
      return () => window.removeEventListener(CHANGE_EVENT, cb);
    },
    getTheme,
  );
}
