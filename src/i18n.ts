import { Fragment, type ReactNode, createElement, useSyncExternalStore } from 'react';

/** Interface languages. English is the source: its texts are the keys of the other dictionaries. */
export const LANGUAGES = [
  { id: 'en', label: 'English' },
  { id: 'de', label: 'Deutsch' },
  { id: 'es', label: 'Español' },
  { id: 'fr', label: 'Français' },
] as const;
export type Language = (typeof LANGUAGES)[number]['id'];
type Dictionary = Record<string, string>;

const LOADERS: Record<Exclude<Language, 'en'>, () => Promise<{ default: Dictionary }>> = {
  de: () => import('./locales/de.json'),
  es: () => import('./locales/es.json'),
  fr: () => import('./locales/fr.json'),
};
const KEY = 'patchcycle.language';
const EVENT = 'patchcycle:languagechange';

let language: Language = 'en';
let dictionary: Dictionary = {};

const known = (raw: string | null | undefined): Language | undefined => LANGUAGES.find((l) => l.id === raw)?.id;

/** Translates an English interface text; `{0}`, `{1}`… take the arguments. Unknown texts stay English. */
export function tr(text: string, ...args: unknown[]): string {
  const found = Object.hasOwn(dictionary, text) ? dictionary[text] : text;
  return args.length ? found.replace(/\{(\d+)\}/g, (_, i) => String(args[Number(i)])) : found;
}

/** Like `tr`, for sentences with elements inside: `{0}`, `{1}`… take the nodes. */
export function trNodes(text: string, ...nodes: ReactNode[]): ReactNode[] {
  return tr(text)
    .split(/\{(\d+)\}/)
    .map((part, i) => createElement(Fragment, { key: i }, i % 2 ? nodes[Number(part)] : part));
}

/** Translates a finished message from the compiler or an importer by finding the `{0}` text it was built from. */
export function trMessage(message: string): string {
  if (Object.hasOwn(dictionary, message)) return dictionary[message];
  for (const key of Object.keys(dictionary)) {
    // Texts that are mostly placeholders would match anything
    if (!key.includes('{0}') || key.replace(/\{\d+\}/g, '').length < 12) continue;
    const order = [...key.matchAll(/\{(\d+)\}/g)].map((m) => Number(m[1]));
    const pattern = key.split(/\{\d+\}/).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+)');
    const match = message.match(new RegExp(`^${pattern}$`, 's'));
    if (!match) continue;
    const args: string[] = [];
    order.forEach((n, i) => (args[n] = tr(match[i + 1])));
    return tr(key, ...args);
  }
  return message;
}

/** Loads the dictionary and switches; a failed download keeps the current language. */
async function load(id: Language): Promise<void> {
  try {
    dictionary = id === 'en' ? {} : (await LOADERS[id]()).default;
  } catch (err) {
    console.warn(`[i18n] could not load "${id}"`, err);
    return;
  }
  language = id;
  document.documentElement.lang = id;
  window.dispatchEvent(new Event(EVENT));
}

export async function setLanguage(raw: string): Promise<void> {
  const id = known(raw) ?? 'en';
  await load(id);
  try {
    localStorage.setItem(KEY, id);
  } catch {
    // storage blocked: the choice lasts until reload
  }
}

/** The remembered language, else the browser's; call before the first render. */
export async function restoreLanguage(): Promise<void> {
  let stored: string | null = null;
  try {
    stored = localStorage.getItem(KEY);
  } catch {
    // storage blocked: use the browser's language
  }
  const id = known(stored) ?? navigator.languages.map((l) => known(l.slice(0, 2).toLowerCase())).find(Boolean) ?? 'en';
  if (id !== 'en') await load(id);
}

export function useLanguage(): Language {
  return useSyncExternalStore(
    (cb) => {
      window.addEventListener(EVENT, cb);
      return () => window.removeEventListener(EVENT, cb);
    },
    () => language,
  );
}
