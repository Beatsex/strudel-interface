import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { setLanguage, tr, trMessage } from './i18n';
import de from './locales/de.json';
import es from './locales/es.json';
import fr from './locales/fr.json';

const placeholders = (text: string) => (text.match(/\{\d+\}/g) ?? []).sort().join();
const sources = readdirSync('src', { recursive: true, encoding: 'utf8' })
  .filter((file) => /\.tsx?$/.test(file) && !file.includes('.test.'))
  .map((file) => readFileSync(join('src', file), 'utf8'))
  .join('\n');

describe('translations', () => {
  it.each(Object.entries({ de, es, fr }))('%s keeps every placeholder', (_, dictionary) => {
    for (const [key, text] of Object.entries(dictionary)) expect(placeholders(text), key).toBe(placeholders(key));
  });

  it('translates texts the app still uses', () => {
    // Placeholders, quotes and split strings look different in the source, so only the longest piece is compared
    const longest = (key: string) => key.split(/\{\d+\}|['"\\]|\. /).sort((a, b) => b.length - a.length)[0];
    expect(Object.keys({ ...de, ...es, ...fr }).filter((key) => !sources.includes(longest(key)))).toEqual([]);
  });
});

describe('tr', () => {
  beforeEach(async () => {
    vi.stubGlobal('document', { documentElement: {} });
    vi.stubGlobal('window', new EventTarget());
    await setLanguage('de');
  });
  afterEach(async () => {
    await setLanguage('en');
    vi.unstubAllGlobals();
  });

  it('fills in values and leaves unknown texts alone', () => {
    expect(tr('Add {0}', 'Reverb')).toBe('Reverb hinzufügen');
    expect(tr('Sunset Lead')).toBe('Sunset Lead');
    expect(tr('constructor')).toBe('constructor');
  });

  it('recognises finished messages', () => {
    expect(trMessage('Clip "A" on "Drums" is hidden by an overlapping clip.')).toBe('Clip „A“ auf „Drums“ wird von einem überlappenden Clip verdeckt.');
    expect(trMessage('Sound files not found in the project folder. Collect All and Save in Live, then import again: a.wav, b.wav and 12 more')).toBe(
      'Klangdateien im Projektordner nicht gefunden. In Live „Collect All and Save“ ausführen und dann erneut importieren: a.wav, b.wav und 12 weitere',
    );
    expect(trMessage('something from the engine')).toBe('something from the engine');
  });

  it.each([
    ['es', 'Archivos de sonido no encontrados en la carpeta del proyecto. Usa «Collect All and Save» en Live y vuelve a importar: a.wav, b.wav y 12 más'],
    ['fr', 'Fichiers son introuvables dans le dossier du projet. Utilise « Collect All and Save » dans Live, puis réimporte : a.wav, b.wav et 12 de plus'],
  ] as const)('translates the "and {1} more" line to %s', async (language, expected) => {
    await setLanguage(language);
    expect(trMessage('Sound files not found in the project folder. Collect All and Save in Live, then import again: a.wav, b.wav and 12 more')).toBe(expected);
  });
});
