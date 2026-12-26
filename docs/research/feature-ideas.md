# Welche Funktionen sich als Nächstes lohnen

> **Stand: 2026-12-26**, geprüft an `origin/main` (Commit `1fa21f3`) und an den installierten Paketen `@strudel/pattern`, `@strudel/midi` 1.4.0 und `superdough` 1.4.0. Aussagen über den Code stammen aus dem Lesen der Quellen; die App wurde dafür nicht bedient.
>
> Die Größen sind **Schätzungen**: **S** = bis etwa ein Tag Arbeit mit Tests, **M** = einige Tage, **L** = ein bis mehrere Wochen.

Maßstab ist das Ziel aus [product.md](../principles/product.md): Menschen ohne Programmierkenntnisse bauen, mischen und spielen ganze Songs, und jedes Project bleibt lesbarer Strudel-Code. Für jeden Vorschlag gilt deshalb: neue Felder sind optional, ein Project ohne sie klingt wie vorher, und kompiliert wird nur in eine Richtung ([ADR 0001](../adr/0001-one-way-grid-to-strudel-compilation.md)).

## Die fünf wichtigsten

### 1. Songlänge ändern und in Abschnitten arrangieren

- **Was man tun kann:** die Zahl der Takte festlegen; Takte über alle Tracks einfügen, löschen und verdoppeln („Refrain noch einmal“); Clips teilen, kopieren und einfügen, auf einen anderen Track ziehen; Abschnitte benennen (Intro, Strophe, Refrain) und dorthin springen.
- **Warum:** ohne das lässt sich in der Oberfläche kein ganzer Song bauen. Ein leeres Project hat 16 Takte, bei 120 BPM in 4/4 sind das 32 Sekunden.
- **Fehlt, weil:** ein leeres Project setzt `totalBars: 16` (`src/store/presets.ts:291`), und die Oberfläche schreibt den Wert nirgends. `updateProjectOptions` erlaubt nur drei andere Felder (`src/store/useProjectStore.ts:86`), das Loop-Ende ist auf `totalBars` begrenzt (`src/components/TransportBar.tsx:368`). Länger wird ein Project nur durch Import, Live-Aufnahme (`src/compiler/recordLive.ts:87`) oder den Agenten (`src/agent/core/operations.ts:135`). Beim Ziehen eines Clips ändert sich nur `startBar` (`src/components/Timeline/ArrangementTimeline.tsx:291-296`), das Clip-Menü kennt Bearbeiten, Duplizieren, Abspielen und Löschen (`:408`).
- **Vorbild:** Live hat Locators, „Cut/Paste/Duplicate/Delete Time“, „Insert Silence“ und „Split“ ([Arrangement View, 6.4, 6.11, 6.12](https://www.ableton.com/en/live-manual/12/arrangement-view/)).
- **Größe:** Länge ändern **S** (zuerst und allein ausliefern), Takte einfügen/löschen und Clips teilen/kopieren/verschieben **M**, benannte Abschnitte **S**.
- **Risiken:** Teilen braucht `offsetBars` an der zweiten Hälfte. Sobald ein Track einen solchen Clip hat, hängt der Compiler `.ribbon(0, Loop-Länge)` an den ganzen Track (`src/compiler/compileProject.ts:389`). Wechsel wie `<a b c>` und Zufall anderer Clips auf diesem Track wiederholen sich dann mit dem Loop. Vor dem Bau am Klang prüfen. Ein längeres Project ändert beim Export ohne Loop die Dauer der Datei, nicht den Inhalt.

### 2. Melodien und Beats einspielen: MIDI-Keyboard und Rechnertastatur

- **Was man tun kann:** den gewählten Track mit Tasten oder Pads spielen; bei laufendem Loop aufnehmen, die Noten landen im Grid, wahlweise quantisiert; mit Metronom und Vorzähler.
- **Warum:** wer keine Noten setzen kann, kann oft trotzdem eine Idee spielen.
- **Fehlt, weil:** die MIDI-Eingabe wertet nur Control Change aus, Noten werden ignoriert (`src/engine/midiLearn.ts:18-20`). Ein Metronom oder Vorzähler kommt im Quellcode nicht vor (Suche nach `metronome`, `count-in`).
- **Quellen:** [Web MIDI API](https://www.w3.org/TR/webmidi/) liefert `midimessage`-Ereignisse; in der Desktop-App stellt `src/platform/webMidiBridge.ts` dieselbe Schnittstelle bereit. Strudel selbst bringt [`midikeys`](https://strudel.cc/learn/input-output/) mit (`node_modules/@strudel/midi/midi.mjs:610`), mit fester Notenlänge; für die Aufnahme ins Grid braucht es eigene Note-on/Note-off-Verarbeitung. Live kennt Overdub, Record Quantization und Count-in ([Recording New Clips, 20.3.3, 20.5, 20.6](https://www.ableton.com/en/live-manual/12/recording-new-clips/)). Für den Zeitausgleich gibt es [`AudioContext.outputLatency`](https://www.w3.org/TR/webaudio/#dom-audiocontext-outputlatency).
- **Größe:** Spielen **S**, Aufnehmen mit Quantisieren **M**, Metronom und Vorzähler **S**.
- **Risiken:** Verzögerung im Browser; das Grid kennt nur 1, 2 oder 4 Takte (`src/types/project.ts:441`). Keine Änderung an gespeicherten Projects, da nur Grid-Daten entstehen. Das Metronom darf weder im Code noch im WAV-Export landen. `listenToMidi` setzt `onmidimessage` je Eingang (`src/engine/midiLearn.ts:83`), also einen Verteiler für Noten und CC bauen, keinen zweiten Empfänger.

### 3. Live spielen mit Controller und Tastatur

- **Was man tun kann:** Clips, Szenen, Stop, Mute und Solo auf Pads oder Tasten legen; zugewiesene Regler wirken auch dann, wenn ihr Track gerade nicht zu sehen ist.
- **Warum:** „perform“ steht im Ziel. Heute geht Launchen nur mit der Maus oder per Tab-Fokus.
- **Fehlt, weil:** MIDI Learn erfasst nur Schieberegler und Knobs (`src/components/MidiLearnButton.tsx:76`), Noten werden ignoriert (`src/engine/midiLearn.ts:18-20`), und ein CC erreicht nur gerade gerenderte Elemente (`:69`). Die Command Palette hat keine Befehle zum Launchen (`src/components/CommandPalette.tsx:44-160`); Szenen starten per Klick (`src/components/Live/SceneLaunchGrid.tsx:167`).
- **Quelle:** Live legt Session-Slots und Schalter auf MIDI-Noten ([MIDI and Key Remote Control, 35.2.2](https://www.ableton.com/en/live-manual/12/midi-and-key-remote-control/)).
- **Größe:** **M**.
- **Risiken:** der Speicherschlüssel `patchcycle.midiMap` und seine Einträge `Kanal:CC` müssen weiter gelesen werden. Kein Einfluss auf den Klang gespeicherter Projects.

### 4. Verläufe im Arrangement: Ein- und Ausblenden, Filterfahrten

- **Was man tun kann:** für einen Clip „von … nach …“ wählen (Lautstärke, Filter, Hallanteil), etwa Fade-out am Ende oder ein Aufbau über 16 Takte.
- **Warum:** ein fertiger Song braucht Übergänge. Heute geht das nur über wiederholte Clips mit verschiedenen Einstellungen oder einen LFO.
- **Fehlt, weil:** `TimelineClip` und `TrackMixer` haben keine Verläufe (`src/types/project.ts:476-525`); LFO-Längen enden bei 8 Takten (`:65`) und wiederholen sich. Der Live-Import meldet Automation als nicht übernommen (`src/compiler/importLiveSet.ts:463`).
- **Quellen:** [Automation in Live, Kapitel 25](https://www.ableton.com/en/live-manual/12/automation-and-editing-envelopes/). In Strudel reicht ein Signal wie `saw.range(a, b).slow(Takte)`; `arrange()` staucht und dehnt jeden Abschnitt für sich (`node_modules/@strudel/pattern/pattern.mjs:1939-1943`), ein Verlauf am Clip-Ausdruck sollte also einmal je Clip ablaufen. **Das ist aus dem Code geschlossen, nicht ausprobiert.**
- **Größe:** Start/Ende je Clip **M**; frei gezeichnete Kurven **L** (erst später).
- **Risiken:** Ein Signal wird je Note einmal gelesen. Ein langer Pad-Ton fährt deshalb nicht mit; das muss die Oberfläche sagen. Der Mixer hängt `.gain()` hinten an und überschreibt ein eigenes `.gain()` (`src/compiler/compileGrid.ts:270`), Fades also über einen multiplizierenden Wert (Velocity oder `postgain`) lösen und mit dem Master-Fader zusammen testen. Das Feld optional halten.

### 5. Spuren und MIDI exportieren

- **Was man tun kann:** je Track eine WAV-Datei (Stems) und die Noten als MIDI-Datei speichern, um anderswo weiterzuarbeiten oder mischen zu lassen.
- **Warum:** fertigstellen heißt oft weitergeben. Der Code bleibt mit, die Audio- und Notendaten kommen dazu.
- **Fehlt, weil:** die Oberfläche exportiert nur den ganzen Mix (`src/App.tsx:130-134`). Stems kann heute nur der Agent (`src/agent/render/nodeAudio.ts:94`, `renderOperation.ts:89`). Einen MIDI-Schreiber gibt es nicht; `importMidi.ts` liest nur.
- **Quellen:** Live exportiert [alle Spuren einzeln und MIDI-Clips](https://www.ableton.com/en/live-manual/12/managing-files-and-sets/) (5.1.3, 5.2.1). Die [Ableton-Recherche](ableton-live-strudel.md), Abschnitt 4, schlägt dasselbe vor.
- **Größe:** Stems **S** (Verfahren ist vorhanden), MIDI **M** (Noten aus `queryArc` des Patterns).
- **Risiken:** einzeln gerendert fehlen Sidechain-Ducking und gemeinsam genutzte Orbits, und jeder Stem läuft durch den Master-Limiter; die Summe der Stems ist also nicht der Mix. Für Stems den Limiter abschalten und das benennen. Kein Einfluss auf gespeicherte Projects.

## Weitere Ideen, ungefähr nach Nutzen

| # | Was man tun kann | Warum es zum Ziel passt | Beleg, dass es fehlt | Quelle | Größe (Schätzung) | Risiken |
|---|---|---|---|---|---|---|
| 6 | **Anschlagstärke je Schlag** im Step Sequencer (auch Wahrscheinlichkeit je Note in der Piano Roll) | Lebendige Drums ohne Code | `DrumLane` hat `chance`, `pitch`, `length` je Step, aber nur eine `gain` für die ganze Lane; `MelodicNote` hat keine `chance` (`src/types/project.ts:404-438`) | [Editing Velocities, 11.5.12](https://www.ableton.com/en/live-manual/12/editing-midi/) | M | Fehlendes Feld = wie heute; `compileGridLayers` erzeugt je Stärke eine Ebene, der Code wird länger. Schließt auch die Lücke beim MIDI-/Live-Import von Drums |
| 7 | **Grids mit 8 oder 16 Takten** | Akkordfolgen und Melodien am Stück | `bars: 1 \| 2 \| 4` (`src/types/project.ts:441`; `compileGrid.ts:179`) | Loop-Länge von Clips in [Live](https://www.ableton.com/en/live-manual/12/arrangement-view/) ist frei | M | Ältere App-Versionen spielen 8 Takte als 1 (`compileGrid.ts:179`) |
| 8 | **Arpeggiator-Modul**: Akkord halten, Muster wählen | Klingt sofort musikalisch | Kein solcher Modultyp in `PatchNodeType` | `arp` in `node_modules/@strudel/pattern/pattern.mjs:1089` | S–M | `arp` greift nur Töne, die gleichzeitig beginnen und enden |
| 9 | **Eigene Audiodatei als Audio-Clip** ins Arrangement ziehen (Gesang, Loop), mit Tempoanpassung | Ganze Songs haben oft Audio | Audio-Clips entstehen nur beim Live-Import (`src/compiler/importMidi.ts:265`); ein gezogenes Sample wird ein Drum-Grid mit einem Schlag (`ArrangementTimeline.tsx:336`), die Regions sind nur lesbar (`ClipEditorDeck.tsx:485`) | Vorhandene `AudioRegion` (`src/types/project.ts:495`) | M | Gestreckte Clips haben an Taktgrenzen eine hörbare Delle (in [PR 54](https://github.com/Beatsex/strudel-interface/pull/54) gemessen: etwa 3 dB, 15 ms) |
| 10 | **Stimme oder Instrument aufnehmen** | Ohne zweites Programm fertig werden | Kein `getUserMedia` und kein `MediaRecorder` in `src/` | [Media Capture](https://www.w3.org/TR/mediacapture-streams/), [MediaStream Recording](https://www.w3.org/TR/mediastream-recording/) | L (baut auf 9 auf) | Latenzausgleich, Speicherplatz, Rückkopplung; Aufnahmen fehlen in Share-Links wie alle lokalen Dateien |
| 11 | **Auftritt als Audiodatei mitschneiden**, mit allen Reglerfahrten | Ein Take hält nur Clip-Starts fest, nicht das Spiel am Regler | Keine Echtzeitaufnahme in `src/`; der WAV-Export rendert offline den Loop (`src/engine/renderWav.ts`) | [`createMediaStreamDestination`](https://www.w3.org/TR/webaudio/#dom-audiocontext-createmediastreamdestination) und [MediaRecorder](https://www.w3.org/TR/mediastream-recording/) | S–M | Ausgabeformat hängt vom Browser ab; hinter dem Master abgreifen |
| 12 | **Tracks duplizieren und umsortieren** | Grundhandgriff beim Schichten | Der Store kennt `addTrack`, `deleteTrack`, `renameTrack`, sonst nichts (`src/store/useProjectStore.ts:79-81`) | übliche DAW-Bedienung | S | Die Kopie braucht eigene IDs und einen eigenen Orbit; Umsortieren ändert die Reihenfolge im Code, nicht den Klang |
| 13 | **Lautheit (LUFS) im Master** anzeigen | Hilft beim Fertigmischen ohne Fachwissen | Nur Peak-Anzeigen in der Oberfläche; die Berechnung gibt es für den Agenten (`src/agent/render/analyze.ts:106`) | [ITU-R BS.1770](https://www.itu.int/rec/R-REC-BS.1770) (im Code genannt, hier nicht nachgelesen) | S–M | Nur Anzeige |
| 14 | **Klangregler (EQ) je Track oder im Master** | „Mehr Bass, weniger Schärfe“ versteht jeder | Nur `lpf`/`hpf`/`bpf`; in `superdough` 1.4.0 keine Shelf- oder Peaking-Filter gefunden; `MasterSettings` ohne EQ (`src/types/project.ts:575`) | [`BiquadFilterNode`](https://www.w3.org/TR/webaudio/#BiquadFilterNode); [Mixing](https://www.ableton.com/en/live-manual/12/mixing/) | Master M, je Track L | Liefe wie der Master außerhalb von Strudel ([ADR 0002](../adr/0002-master-section-outside-strudel.md)) und widerspräche „One Project, one program“. Erst entscheiden |
| 15 | **Gemeinsamer Hall/Echo (Sends) und Gruppen** | Einheitlicher Raum, weniger Regler | `TrackMixer` hat nur Gain, Pan, Mute, Solo (`src/types/project.ts:519`); Hall und Delay hängen am Orbit (`superdough.mjs:521`) | [Return und Group Tracks, 18.3–18.4](https://www.ableton.com/en/live-manual/12/mixing/) | L | Ändert Orbit-Vergabe und damit leicht den Klang; nicht klar, ob sauber als Strudel-Code ausdrückbar |
| 16 | **Launch-Quantisierung wählen und Follow Actions** | Freieres Live-Spiel | Starts immer zum nächsten Takt (`src/store/useLiveStore.ts:12`; Guide, „Arrange“) | [Launching Clips, 17.4 und 17.7](https://www.ableton.com/en/live-manual/12/launching-clips/) | S bzw. M | Kürzere Raster müssen zum Vorlauf des Schedulers passen |
| 17 | **Bildschirm wach halten** beim Auftritt | Kein Abdunkeln mitten im Set | Kein `wakeLock` in `src/` | [Screen Wake Lock](https://www.w3.org/TR/screen-wake-lock/) | S | Nicht überall unterstützt (nicht geprüft) |

MIDI-Clock, Ableton Link und der Import von MIDI-Effekten sind bereits in der [Ableton-Recherche](ableton-live-strudel.md) beschrieben und werden hier nicht wiederholt. Offline-Sounds für die Desktop-App liegen in [PR 57](https://github.com/Beatsex/strudel-interface/pull/57) offen.

## Stand von Issue #46 (Live-Projektordner importieren)

[Issue #46](https://github.com/Beatsex/strudel-interface/issues/46) ist offen, aber im Kern umgesetzt ([PR 54](https://github.com/Beatsex/strudel-interface/pull/54)): Ordner ablegen oder wählen, Set-Auswahl, fehlende und nicht dekodierbare Dateien, Simpler und Drum Racks mit Grundton, Audio-Clips. Browsertests dazu stehen in `e2e/liveSet.e2e.ts`.

Offen:

- **Kein echtes Live Set geprüft** und gestreckte Clips nicht nach Gehör beurteilt. Beides nennt PR 54 selbst; die Spec verlangt den Hörvergleich vor der Freigabe. **Größe S**, braucht aber ein Set und Ohren.
- Laut PR 54 nicht enthalten: Pan, Filter und Cent-Stimmung je Pad bei Samplern. Clip-Fades, Envelopes, ungleichmäßige Warp-Marker und das Bearbeiten von Regions schließt die Spec selbst aus.
- Beim Wählen über den Knopf zeigt die App, anders als beim Ablegen, keinen Hinweis „Ordner wird gelesen“ (`src/components/ProjectsPopover.tsx:72-87`, Story 11). **S**.

## Nicht geprüft

- Nichts davon wurde in der laufenden App ausprobiert, auch nicht die Grenze von 16 Takten; sie folgt aus den Quellstellen oben. „Fehlt“ heißt: im Quellcode gesucht und nicht gefunden.
- Ob Verläufe über `saw … slow()` in `arrange()` wie erwartet klingen (Vorschlag 4).
- Wie stark `.ribbon()` nach dem Teilen eines Clips den Klang anderer Clips ändert (Vorschlag 1).
- Latenz beim Einspielen und bei Aufnahmen; Unterstützung der genannten Browser-APIs in Safari, Firefox und der Desktop-Webview.
- Von den DAWs wurde nur das Handbuch von Ableton Live 12 gelesen.
- Es gibt keine Nutzerbefragung. Die Reihenfolge ist eine Einschätzung.
