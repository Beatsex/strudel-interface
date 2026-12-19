export interface Command {
  id: string;
  label: string;
  group: string;
  /** e.g. "Space", "M", "[", "Mod+K" (Mod = Cmd on Mac, Ctrl elsewhere). */
  shortcut?: string;
  run: () => void;
}

type KeyLike = Pick<KeyboardEvent, 'key' | 'code' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

export function matchesShortcut(e: KeyLike, combo: string): boolean {
  const parts = combo.split('+');
  const key = parts[parts.length - 1];
  const wantMod = parts.includes('Mod');
  if (wantMod !== (e.metaKey || e.ctrlKey) || e.altKey) return false;
  if (key === 'Space') return e.code === 'Space' && e.shiftKey === parts.includes('Shift');
  if (/^[a-z]$/i.test(key)) {
    return e.key.toLowerCase() === key.toLowerCase() && e.shiftKey === parts.includes('Shift');
  }
  // Symbols and digits: the shift state is part of the produced character, so compare e.key only.
  return e.key === key;
}

export function formatShortcut(combo: string): string {
  return combo.replace('Mod+', IS_MAC ? '⌘' : 'Ctrl+');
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
