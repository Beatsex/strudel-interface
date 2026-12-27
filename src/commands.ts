export interface Command {
  id: string;
  label: string;
  group: string;
  /** e.g. "Space", "M", "[", "Mod+K" (Mod = Cmd on Mac, Ctrl elsewhere). */
  shortcut?: string;
  /** More keys that run it, not shown (e.g. the older single-key form next to an FL-style combo). */
  keys?: string[];
  /** Run even if another handler already called preventDefault (the patch canvas does for Delete). */
  evenIfHandled?: boolean;
  /** While false the keys are left to the browser. */
  when?: () => boolean;
  run: () => void;
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function matchesShortcut(e: KeyLike, combo: string): boolean {
  const parts = combo.split('+');
  // "Mod++" names the plus key itself
  const key = combo === '+' || combo.endsWith('++') ? '+' : parts[parts.length - 1];
  if (parts.includes('Alt')) {
    // Alt combos match the physical key: Option+digit types symbols on a Mac, and AltGr (Ctrl+Alt) is not Alt.
    if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey !== parts.includes('Shift')) return false;
    if (/^[0-9]$/.test(key)) return e.code === `Digit${key}`;
    if (/^[a-z]$/i.test(key)) return e.code === `Key${key.toUpperCase()}`;
    return e.key === key;
  }
  const wantMod = parts.includes('Mod');
  // AltGr arrives as Ctrl+Alt; on e.g. German layouts it is needed to type [ and ].
  const altGr = e.ctrlKey && e.altKey && !e.metaKey && key.length === 1 && !/[a-z0-9]/i.test(key);
  if (altGr) return !wantMod && e.key === key;
  if (wantMod !== (e.metaKey || e.ctrlKey) || e.altKey) return false;
  if (key === 'Space') return e.code === 'Space' && e.shiftKey === parts.includes('Shift');
  if (/^[a-z]$/i.test(key)) {
    return e.key.toLowerCase() === key.toLowerCase() && e.shiftKey === parts.includes('Shift');
  }
  // Symbols and digits: the shift state is part of the produced character, so compare e.key only.
  return e.key === key;
}

export function formatShortcut(combo: string): string {
  return combo.replace('Mod+', IS_MAC ? '⌘' : 'Ctrl+').replace('Alt+', IS_MAC ? '⌥' : 'Alt+').replace('ArrowLeft', '←').replace('ArrowRight', '→');
}

/** Every query word must appear in "group label" (case-insensitive). */
export function filterCommands(commands: Command[], query: string): Command[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return commands;
  return commands.filter((c) => {
    const hay = `${c.group} ${c.label}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export function isTypingTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return Boolean(
    el &&
      (el.tagName === 'INPUT' ||
        el.tagName === 'TEXTAREA' ||
        el.tagName === 'SELECT' ||
        el.isContentEditable),
  );
}
