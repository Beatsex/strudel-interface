<div align="center">

<img src="logo.svg" width="88" alt="">

# Strudel Interface

**Die modulare DAW, die [Strudel](https://strudel.cc)-Code schreibt.**

Clips arrangieren, Klänge patchen, in dB mischen und live spielen, alles im Browser. Aus jedem Schritt wird lesbarer Code.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Lizenz: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)
[![Strudel](https://img.shields.io/badge/engine-Strudel-22d3ee)](https://strudel.cc)

[English](../README.md) · **Deutsch** · [Español](README.es.md) · [Français](README.fr.md)

### [▶ Strudel Interface öffnen](https://beatsex.github.io/strudel-interface/)

Ohne Installation, ohne Konto.

[Anleitung](guide.md) · [Tastenkürzel](guide.md#keyboard-shortcuts) · [Zugriff für KI-Agenten](agent-cli.md) · [Entwicklung](development.md)

<sub>Die verlinkten Dokumente sind auf Englisch. Die App selbst gibt es auf Deutsch.</sub>

</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="screenshots/theme-vellum.png">
  <img src="screenshots/main.png" alt="Strudel Interface spielt Synthwave Drive: Arrangement, Modul-Patch, Mixer und Strudel-Code, in dem die klingenden Noten aufleuchten">
</picture>

## Warum Strudel Interface

Strudel macht Musik aus Code. Eine DAW macht sie aus Clips, Reglern und Fadern. Strudel Interface gibt dir beides zugleich: Du arbeitest wie in einer DAW, und das Projekt ist immer ein einziges Strudel-Programm, das du lesen, verstehen und mitnehmen kannst. Zum Beispiel dieser Bass:

![Bass-Patch: Noten, Rechteck-Oszillator, Filter und Hüllkurve, verbunden mit dem Spurausgang](screenshots/patch.png)

Daraus wird dieser Code:

```js
octave_bass: note("<[a1 a1 a2 a1]*4 [f1 f1 f2 f1]*4 [c2 c2 c3 c2]*4 [g1 g1 g2 b1]*4>")
  .s('square').adsr("0.005:0.12:0.4:0.05")
  .lpf(900).lpq(3).lpenv(1.5).ftype('24db')
  .gain(0.8).orbit(2)
```

Noten leuchten im Code auf, während sie klingen. Du kannst das Programm kopieren, herunterladen oder den ganzen Song mit einem Klick auf strudel.cc öffnen.

## Schnellstart

1. [Öffne die App](https://beatsex.github.io/strudel-interface/) und drück die Leertaste, um die Demo zu hören.
2. Wähle im Projektmenü ein anderes der 18 Presets.
3. Klick auf eine Spur, um ihren Patch zu sehen, oder doppelt auf einen Clip, um Schritte und Noten zu bearbeiten.
4. Mit `Strg/Cmd+K` durchsuchst du alle Aktionen.

## Funktionen

| Bereich | Was du bekommst |
| --- | --- |
| **Arrangieren** | Clips auf einer Taktleiste mit Loop-Bereich, in denen du Noten und Schläge siehst |
| **Live spielen** | Clips und Szenen zum nächsten Takt starten und den Auftritt ins Arrangement aufnehmen |
| **Patchen** | 42 Module: Synths, Samples, Pattern-Werkzeuge und Effekte, mit einem LFO für jeden Regler |
| **Sequenzen** | Step Sequencer und Piano Roll, von 1/64 bis zu einem ganzen Takt, gerade, punktiert oder triolisch |
| **Variieren und vergleichen** | Eine dichtere, sparsamere oder halb so schnelle Fassung eines Clips ausprobieren, während er läuft; zwei Fassungen des Projekts als A und B behalten |
| **Mischen** | Fader in dB, Stereo-Spitzenpegel in dBFS, Sidechain, MIDI Learn und ein Master-Zug mit Soft-Clipper, Stereobreite und Limiter |
| **Klänge** | Über 1.300 Klänge zum Durchsuchen, dazu eigene Audiodateien und Strudel-Sample-Pakete |
| **Visuals** | [Hydra](https://hydra.ojack.xyz)-Grafiken, die auf die Musik reagieren |
| **Import und Export** | MIDI-Dateien und Ableton Live Sets oder ganze Projektordner (Noten und Mixer; ein Ordner bringt auch die Samples aus Simpler und Drum Racks und die Audio-Clips mit; fehlende Klangdateien werden aufgelistet) hinein; WAV, Links zum Teilen, Projektdateien und Strudel-Code heraus |
| **Sprachen** | Englisch, Deutsch, Spanisch und Französisch |

### Live spielen und behalten

Starte Clips im Live-Tab und drück auf *Aufnehmen*. Was du spielst, landet als Clips im Arrangement: in den Takten, in denen du es gehört hast, oder hinter dem, was dort schon steht. Rückgängig machst du es in einem Schritt.

![Aufnahme im Live-Tab: Drei Clips laufen, ein vierter wartet auf den nächsten Takt, darüber das Arrangement](screenshots/live.png)

### Drums programmieren, Variationen ausprobieren

Jeder Schritt hat eigene Wahrscheinlichkeit und Wiederholungen, jede Zeile eigene Lautstärke. Eine Variation klingt sofort: *Übernehmen* schreibt sie in den Clip, *Abbrechen* holt deine Fassung zurück.

![Step Sequencer probiert eine dichtere Variation eines 2-Step-Drum-Patterns aus](screenshots/clip-editor.png)

### Melodien und Akkorde schreiben

Zeichne Noten, setze Akkorde oder tippe eine Akkordfolge wie `ii7 V7 I`. Hervorgehobene Tonleitern und die Noten deiner anderen Spuren helfen dir, in der Tonart zu bleiben.

![Piano Roll mit einer Lead-Melodie und Anschlagstärken](screenshots/piano-roll.png)

<details>
<summary><b>Fünf Themes</b></summary>

Graphite und vier weitere, im Menü *Ansicht* über dem Patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Studio Grey](screenshots/theme-studio-grey.png) | ![Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Vellum](screenshots/theme-vellum.png) | ![Patch Panel](screenshots/theme-patch-panel.png) |

</details>

## So funktioniert es

Ein Projekt ist ein einfaches JSON-Dokument. Ein Compiler macht daraus ein Strudel-Programm, das die Strudel-Engine spielt. Mixer- und Reglerbewegungen gehen direkt an die Engine, deshalb startet beim Drehen nichts neu.

```mermaid
flowchart LR
  UI["Oberfläche"] --> P["Projekt (JSON)"]
  AI["KI-Agenten, Skripte"] --> P
  P --> C["Compiler"] --> S["Strudel-Code"] --> E["Strudel-Engine"]
  UI -. "Fader und Regler, live" .-> E
```

## Auch für KI-Agenten gebaut

Dieselben Projekte lassen sich ohne Browser über die Kommandozeile oder einen MCP-Server bauen. Weil ein Agent nicht hören kann, misst `render` das Ergebnis: Lautheit, Übersteuerung, Stille und Timing, dazu ein Spektrogramm.

```bash
npm run agent -- project new beat.json --name Night
npm run agent -- track add beat.json --name Beat --kind drums
npm run agent -- render beat.json --text
```

Alle Operationen und die MCP-Einrichtung stehen unter [Agent access](agent-cli.md).

## Lokal starten

Du brauchst [Node.js](https://nodejs.org) 22.

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

| Befehl | Was er tut |
| --- | --- |
| `npm test` | Logik-Tests |
| `npm run test:e2e` | Browser-Tests; vorher einmal `npx playwright install chromium` ausführen |
| `npm run build` | Fertige Version bauen |
| `npm run tauri:dev` | [Desktop-App](development.md#desktop-app) mit Tauri |

Gebaut mit React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow und Strudel. Der Code ist unter [Development](development.md) erklärt.

## Stand und Feedback

Strudel Interface ist jung (0.x) und ändert sich oft. Automatisch getestet wird es in Chromium; andere Browser können sich anders verhalten. Projekte werden in deinem Browser gespeichert. Exportiere die wichtigen deshalb als Datei.

Fehler gefunden oder etwas vermisst? [Eröffne ein Issue](https://github.com/Beatsex/strudel-interface/issues).

## Lizenz und Dank

[GNU AGPL-3.0-or-later](../LICENSE), wie [Strudel](https://codeberg.org/uzu/strudel), auf dem Strudel Interface aufbaut. Danke an die Communitys von Strudel und TidalCycles für die Engine und die Sample-Pakete.
