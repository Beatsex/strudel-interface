<div align="center">

<img src="logo.svg" width="80" alt="">

# Strudel Interface

**Eine modulare DAW im Browser, angetrieben von [Strudel](https://strudel.cc).**

Clips arrangieren, Klänge patchen und in dB mischen. Aus jedem Schritt wird lesbarer Strudel-Code.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Lizenz: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)

[English](../README.md) · **Deutsch** · [Español](README.es.md) · [Français](README.fr.md)

### [▶ Strudel Interface öffnen](https://beatsex.github.io/strudel-interface/)

Ohne Installation, ohne Konto.

[Anleitung](guide.md) · [Tastenkürzel](guide.md#keyboard-shortcuts) · [Zugriff für KI-Agenten](agent-cli.md) · [Entwicklung](development.md)

<sub>Die verlinkten Dokumente sind auf Englisch. Die App selbst gibt es auf Deutsch.</sub>

</div>

![Strudel Interface spielt Synthwave Drive: Arrangement, Modul-Patch, Mixer und der laufende Strudel-Code](screenshots/main.png)

## Schnellstart

1. [Öffne die App](https://beatsex.github.io/strudel-interface/) und drück die Leertaste, um die Demo zu hören.
2. Wähle im Projektmenü ein anderes der 18 Presets.
3. Klick auf eine Spur, um ihren Patch zu sehen, oder doppelt auf einen Clip, um Schritte und Noten zu bearbeiten.

## Funktionen

| Bereich | Was du bekommst |
| --- | --- |
| **Arrangieren** | Clips auf einer Taktleiste, Loop-Bereich und ein Live-Tab zum Starten von Szenen |
| **Patchen** | 31 Module: Synths, Samples, Pattern-Werkzeuge und Effekte, mit einem LFO für jeden Regler |
| **Sequenzen** | Step Sequencer und Piano Roll, von 1/64 bis zu einem ganzen Takt, gerade, punktiert oder triolisch |
| **Mischen** | Fader in dB, Stereo-Spitzenpegel in dBFS, Sidechain, MIDI Learn |
| **Klänge** | 1.350 Klänge zum Durchsuchen, dazu eigene Audiodateien und Strudel-Sample-Pakete |
| **Visuals** | Hydra-Grafiken, die auf die Musik reagieren |
| **Import und Export** | MIDI-Dateien hinein; WAV, Links zum Teilen und Strudel-Code heraus |
| **Sprachen** | Englisch, Deutsch, Spanisch und Französisch, im Menü neben den Themes |

**Module zu einem Klang verbinden**

![Bass-Patch: Noten, Rechteck-Oszillator, Filter und Hüllkurve, verbunden mit dem Spurausgang](screenshots/patch.png)

**Drums programmieren**

![Step Sequencer mit einem 2-Step-Drum-Pattern](screenshots/clip-editor.png)

**Melodien schreiben**

![Piano Roll mit einer Lead-Melodie und Anschlagstärken](screenshots/piano-roll.png)

## Themes

Graphite (Bild oben) und vier weitere, im Theme-Menü über dem Patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Theme Studio Grey](screenshots/theme-studio-grey.png) | ![Theme Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Theme Vellum](screenshots/theme-vellum.png) | ![Theme Patch Panel](screenshots/theme-patch-panel.png) |

## Lokal starten

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

`npm test` startet die Tests, `npm run build` erstellt die fertige Version. Gebaut mit React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow und Strudel. Es gibt auch eine [Desktop-App](development.md#desktop-app) sowie eine [Kommandozeile und einen MCP-Server](agent-cli.md) für KI-Agenten.

## Lizenz

[GNU AGPL-3.0-or-later](../LICENSE), wie [Strudel](https://codeberg.org/uzu/strudel), auf dem Strudel Interface aufbaut. Danke an die Communitys von Strudel und TidalCycles für die Engine und die Sample-Pakete.
