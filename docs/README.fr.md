<div align="center">

<img src="logo.svg" width="80" alt="">

# Strudel Interface

**Un DAW modulaire dans le navigateur, propulsé par [Strudel](https://strudel.cc).**

Arrange des clips, relie des modules et mixe en dB. Chaque geste devient du code Strudel lisible.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Licence : AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)

[English](../README.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Français**

### [▶ Ouvrir Strudel Interface](https://beatsex.github.io/strudel-interface/)

Sans installation, sans compte.

[Guide d'utilisation](guide.md) · [Raccourcis](guide.md#keyboard-shortcuts) · [Accès pour agents IA](agent-cli.md) · [Développement](development.md)

<sub>Les documents liés sont en anglais. L'application, elle, existe en français.</sub>

</div>

![Strudel Interface joue Synthwave Drive : arrangement, patch de modules, mixeur et code Strudel en direct](screenshots/main.png)

## Démarrage rapide

1. [Ouvre l'application](https://beatsex.github.io/strudel-interface/) et appuie sur la barre d'espace pour écouter la démo.
2. Choisis un autre des 18 presets dans le menu des projets.
3. Clique sur une piste pour voir son patch, ou double-clique sur un clip pour modifier ses pas et ses notes.

## Fonctions

| Domaine | Ce que tu obtiens |
| --- | --- |
| **Arrangement** | Des clips sur une timeline en mesures, une zone de boucle et un onglet live pour lancer des scènes |
| **Patch** | 31 modules : synthés, samples, outils de pattern et effets, avec un LFO pour chaque bouton |
| **Séquences** | Séquenceur pas à pas et piano roll, de 1/64 à une mesure entière, en binaire, pointé ou triolet |
| **Mixage** | Faders en dB, crête-mètres stéréo en dBFS, sidechain et MIDI learn |
| **Sons** | 1 350 sons à parcourir, plus tes fichiers audio et des packs de samples Strudel |
| **Visuels** | Des images Hydra qui réagissent à la musique |
| **Import et export** | Fichiers MIDI en entrée ; WAV, liens de partage et code Strudel en sortie |
| **Langues** | Anglais, allemand, espagnol et français, dans le menu à côté des thèmes |

**Relie des modules pour créer un son**

![Patch de basse : notes, oscillateur carré, filtre et enveloppe reliés à la sortie de la piste](screenshots/patch.png)

**Programme des batteries**

![Séquenceur pas à pas avec un rythme 2-step](screenshots/clip-editor.png)

**Écris des mélodies**

![Piano roll avec une mélodie principale et ses vélocités](screenshots/piano-roll.png)

## Thèmes

Graphite (image ci-dessus) et quatre autres, dans le menu des thèmes au-dessus du patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Thème Studio Grey](screenshots/theme-studio-grey.png) | ![Thème Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Thème Vellum](screenshots/theme-vellum.png) | ![Thème Patch Panel](screenshots/theme-patch-panel.png) |

## Lancer en local

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

`npm test` lance les tests et `npm run build` crée la version finale. Réalisé avec React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow et Strudel. Il existe aussi une [application de bureau](development.md#desktop-app) ainsi qu'une [ligne de commande et un serveur MCP](agent-cli.md) pour les agents IA.

## Licence

[GNU AGPL-3.0-or-later](../LICENSE), comme [Strudel](https://codeberg.org/uzu/strudel), sur lequel repose Strudel Interface. Merci aux communautés Strudel et TidalCycles pour le moteur et les packs de samples.
