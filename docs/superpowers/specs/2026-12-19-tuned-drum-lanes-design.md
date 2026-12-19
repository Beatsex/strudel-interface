# Gestimmte Drum-Kanäle und direkter Doppelklick in den Editor

Stand: 2026-12-19 · kurze Design-Notiz

## Warum

Beim Beatbauen im Fluss bleiben: Doppelklick auf einen Clip landet sofort im Editor, und jeder Kanal im
Step Sequencer lässt sich wie in FL als Piano Roll öffnen, um Schlägen Tonhöhe und Länge zu geben
(808-Basslinien, gestimmte Toms).

## Ziele

1. **Doppelklick auf einen Arrangement-Clip** öffnet direkt Step Sequencer (Drums) bzw. Piano Roll (Melodie).
   - Lässt sich der Clip verlustfrei ins Raster übertragen (gleiche Anschläge; bei Melodie auch gleiche
     Längen), wird still umgewandelt. Strg+Z macht es rückgängig. Trifft 50 von 59 Preset-Pattern-Clips.
   - Sonst öffnet der Editor trotzdem, mit einer Hinweiszeile („Dieser Clip enthält Rhythmen, die das
     16tel-Raster nicht genau abbilden kann; beim Umwandeln werden sie gerundet“) und „Trotzdem umwandeln“.
     Ohne Klick bleibt der Clip unverändert.
   - Code-Clips und Akkord-Module ohne Raster-Quelle verhalten sich wie heute.
2. **Jeder Drum-Kanal hat ein Piano Roll.** Schläge bekommen optional Tonhöhe und Länge.

## Nicht-Ziele

- Kanal als beliebiges Instrument (Synth-Kanal in der Drum-Spur): später, Ansatz B.
- Velocity pro Schlag im Kanal-Piano-Roll: die Kanal-Lautstärke (Knopf) bleibt der Regler; die
  Velocity-Leiste wird im Kanal-Modus ausgeblendet.
- Höhere Rasterauflösung (32tel, Triolen).

## Anti-Ziele

- Ein Kanal ohne gesetzte Tonhöhen/Längen darf sich in Code und Klang nicht ändern.
- Kein Umwandeln, das Musik verliert, ohne dass der Nutzer es ausdrücklich bestätigt.
- Gespeicherte Projekte laden ohne Migration.

## Ansätze (gewählt: A)

- **A – Tonhöhe und Länge als Zusatz zu den Schritten (gewählt).** `steps` bleibt die einzige Quelle für
  Anschläge; dazu optionale Maps pro Schritt wie das vorhandene `chance`. Kleinster Umbau, keine Migration,
  Schritte und Noten können nicht auseinanderlaufen.
- B – Kanal wechselt in einen Noten-Modus mit eigener Notenliste. Näher an „Kanal = Instrument“, aber zwei
  Speicherformen und ein Umschaltmoment.
- Verworfen: alle Kanäle auf Notenlisten umstellen (Zwangsmigration ohne Nutzen).

## Entscheidungen

- **Datenmodell:** `DrumLane.pitch?: Record<step, string>` (z. B. `"eb2"`), `DrumLane.length?: Record<step, number>`
  (Schritte, nur gespeichert wenn ≠ 1). Schritt entfernen löscht auch dessen Einträge (wie heute bei `chance`).
- **Klang:** Sample-Grundton ist **C2** (superdough transponiert um den Abstand zu MIDI 36). Ein Kanal mit
  Tonhöhen oder Längen wird als eigene Schicht übersetzt: `s("bd@2 ~ bd").note("c2@2 ~ eb2")` – beide Strings
  haben dieselbe Form, also trifft jede Note genau ihren Schlag. Schritte ohne eigene Tonhöhe spielen C2.
- **Länge (meine Entscheidung):** Hat ein Kanal mindestens eine Länge ≠ 1, bekommt seine Schicht `.clip(1)`:
  das Sample endet am Notenende. Kanäle ohne Längen klingen wie bisher voll aus. Folge: In so einem Kanal
  werden auch 1-Schritt-Noten auf eine 16tel gekürzt.
- **Öffnen (meine Entscheidung):** pro Kanal ein kleines Klaviatur-Symbol neben dem Namen, dazu Rechtsklick
  auf den Kanal → „Im Piano Roll öffnen“. Kopfzeile zeigt „Drums / Four-on-Floor / sd“ mit Zurück zum Step
  Sequencer (Klick oder Esc).
- **Piano Roll:** dasselbe Piano Roll wie für Melodien (Werkzeuge, Tastatur, Auswahl), nur dass es die Noten
  eines Kanals liest und schreibt. Startet auf dem Oktavbereich der tiefsten Note, sonst um C2.
- **Vorschau im Arrangement** zeigt gestimmte Kanäle weiter als Zeile pro Sound (unverändert).

## Dem Bauenden überlassen

- Wie das Piano Roll zwischen Clip-Noten und Kanal-Noten umschaltet (Props/Adapter).
- Prüfung „verlustfrei“: Anschläge (und bei Melodie Längen) des Originals mit dem umgewandelten Raster
  über die Cliplänge vergleichen; Tests für beide Fälle.
- Tests: Kanal ohne Tonhöhen → unveränderter Code; gestimmter Kanal → `s(...).note(...)`, gleiche Form;
  Länge → `@n` und `.clip(1)`.
