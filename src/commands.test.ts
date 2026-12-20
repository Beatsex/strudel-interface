import { describe, expect, it } from 'vitest';
import { type Command, filterCommands, matchesShortcut } from './commands';

const key = (k: string, mods: Partial<KeyboardEvent> = {}) => ({
  key: k,
  code: k === ' ' ? 'Space' : `Key${k.toUpperCase()}`,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});

describe('matchesShortcut', () => {
  it('matches plain letters case-insensitively without modifiers', () => {
    expect(matchesShortcut(key('m'), 'M')).toBe(true);
    expect(matchesShortcut(key('m', { ctrlKey: true }), 'M')).toBe(false);
    expect(matchesShortcut(key('M', { shiftKey: true }), 'M')).toBe(false);
  });

  it('treats Mod as Ctrl or Cmd', () => {
    expect(matchesShortcut(key('k', { ctrlKey: true }), 'Mod+K')).toBe(true);
    expect(matchesShortcut(key('k', { metaKey: true }), 'Mod+K')).toBe(true);
    expect(matchesShortcut(key('k'), 'Mod+K')).toBe(false);
  });

  it('matches Space by code and symbols by key', () => {
    expect(matchesShortcut(key(' '), 'Space')).toBe(true);
    expect(matchesShortcut(key('['), '[')).toBe(true);
    expect(matchesShortcut(key('?', { shiftKey: true }), '?')).toBe(true);
    expect(matchesShortcut(key('[', { altKey: true }), '[')).toBe(false);
    // AltGr (Ctrl+Alt) on German layouts
    expect(matchesShortcut(key('[', { ctrlKey: true, altKey: true }), '[')).toBe(true);
    expect(matchesShortcut(key('k', { ctrlKey: true, altKey: true }), 'Mod+K')).toBe(false);
  });

  it('matches Mod with =, - and + (zoom keys)', () => {
    expect(matchesShortcut(key('=', { ctrlKey: true }), 'Mod+=')).toBe(true);
    expect(matchesShortcut(key('-', { metaKey: true }), 'Mod+-')).toBe(true);
    expect(matchesShortcut(key('+', { ctrlKey: true }), 'Mod++')).toBe(true);
    expect(matchesShortcut(key('+', { ctrlKey: true, shiftKey: true }), 'Mod++')).toBe(true);
    expect(matchesShortcut(key('+'), 'Mod++')).toBe(false);
    expect(matchesShortcut(key('=', { ctrlKey: true }), 'Mod++')).toBe(false);
  });
});

describe('filterCommands', () => {
  const cmds: Command[] = [
    { id: 'a', group: 'View', label: 'Toggle mixer', run: () => {} },
    { id: 'b', group: 'Module', label: 'Add Reverb', run: () => {} },
  ];
  it('requires every word to match group or label', () => {
    expect(filterCommands(cmds, '').length).toBe(2);
    expect(filterCommands(cmds, 'module rev').map((c) => c.id)).toEqual(['b']);
    expect(filterCommands(cmds, 'mixer reverb')).toEqual([]);
  });
});

describe('Alt shortcuts', () => {
  const digit = (n: string, mods: Partial<KeyboardEvent> = {}) => ({
    key: n,
    code: `Digit${n}`,
    ctrlKey: false,
    metaKey: false,
    altKey: true,
    shiftKey: false,
    ...mods,
  });
  it('matches Alt+digit by physical key, even when Option types a symbol', () => {
    expect(matchesShortcut(digit('1'), 'Alt+1')).toBe(true);
    expect(matchesShortcut({ ...digit('1'), key: '¡' }, 'Alt+1')).toBe(true);
    expect(matchesShortcut(digit('2'), 'Alt+1')).toBe(false);
  });
  it('needs Alt, and ignores AltGr and Cmd', () => {
    expect(matchesShortcut(digit('1', { altKey: false }), 'Alt+1')).toBe(false);
    expect(matchesShortcut(digit('1', { ctrlKey: true }), 'Alt+1')).toBe(false);
    expect(matchesShortcut(digit('1', { metaKey: true }), 'Alt+1')).toBe(false);
  });
  it('keeps plain "1" from firing on Alt+1', () => {
    expect(matchesShortcut(digit('1'), '1')).toBe(false);
  });
});
