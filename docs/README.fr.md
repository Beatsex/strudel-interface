<div align="center">

<img src="logo.svg" width="88" alt="">

# Strudel Interface

**Le DAW modulaire qui écrit du code [Strudel](https://strudel.cc).**

Arrange des clips, relie des modules, mixe en dB et joue en live, le tout dans le navigateur. Chaque geste devient du code lisible.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Licence : AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)
[![Strudel](https://img.shields.io/badge/engine-Strudel-22d3ee)](https://strudel.cc)

[English](../README.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Français**

### [▶ Ouvrir Strudel Interface](https://beatsex.github.io/strudel-interface/)

Sans installation, sans compte.

[Guide d'utilisation](guide.md) · [Raccourcis](guide.md#keyboard-shortcuts) · [Accès pour agents IA](agent-cli.md) · [Développement](development.md)

<sub>Les documents liés sont en anglais. L'application, elle, existe en français.</sub>

</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="screenshots/theme-vellum.png">
  <img src="screenshots/main.png" alt="Strudel Interface joue Synthwave Drive : arrangement, patch de modules, mixeur et code Strudel où les notes jouées s'allument">
</picture>

## Pourquoi Strudel Interface

Strudel fait de la musique avec du code. Un DAW la fait avec des clips, des boutons et des faders. Strudel Interface te donne les deux à la fois : tu travailles comme dans un DAW, et le projet est toujours un seul programme Strudel que tu peux lire, étudier et emporter. Par exemple, cette basse :

![Patch de basse : notes, oscillateur carré, filtre et enveloppe reliés à la sortie de la piste](screenshots/patch.png)

devient ce code :

```js
octave_bass: note("<[a1 a1 a2 a1]*4 [f1 f1 f2 f1]*4 [c2 c2 c3 c2]*4 [g1 g1 g2 b1]*4>")
  .s('square').adsr("0.005:0.12:0.4:0.05")
  .lpf(900).lpq(3).lpenv(1.5).ftype('24db')
  .gain(0.8).orbit(2)
```

Les notes s'allument dans le code quand elles sonnent. Tu peux copier le programme, le télécharger ou ouvrir tout le morceau sur strudel.cc en un clic.

## Démarrage rapide

1. [Ouvre l'application](https://beatsex.github.io/strudel-interface/) et appuie sur la barre d'espace pour écouter la démo.
2. Choisis un autre des 18 presets dans le menu des projets.
3. Clique sur une piste pour voir son patch, ou double-clique sur un clip pour modifier ses pas et ses notes.
4. Appuie sur `Ctrl/Cmd+K` pour chercher n'importe quelle action.

## Fonctions

| Domaine | Ce que tu obtiens |
| --- | --- |
| **Arrangement** | Des clips sur une timeline en mesures avec une zone de boucle, dessinés avec leurs notes et leurs frappes |
| **Live** | Lance des clips et des scènes à la mesure suivante et enregistre ta performance dans l'arrangement |
| **Patch** | 42 modules : synthés, samples, outils de pattern et effets, avec un LFO pour chaque bouton |
| **Séquences** | Séquenceur pas à pas et piano roll, de 1/64 à une mesure entière, en binaire, pointé ou triolet |
| **Varier et comparer** | Essaie une version plus dense, plus légère ou à mi-tempo d'un clip pendant qu'il joue ; garde deux versions du projet, A et B |
| **Mixage** | Faders en dB, crête-mètres stéréo en dBFS, sidechain, MIDI learn et une tranche master avec soft clipper, largeur stéréo et limiteur |
| **Sons** | Plus de 1 300 sons à parcourir, plus tes fichiers audio et des packs de samples Strudel |
| **Visuels** | Des images [Hydra](https://hydra.ojack.xyz) qui réagissent à la musique |
| **Import et export** | Fichiers MIDI et Live Sets Ableton ou dossiers de projet entiers (notes et mixage ; un dossier apporte aussi les échantillons de Simpler et de Drum Rack ainsi que les clips audio ; les fichiers son manquants sont listés) en entrée ; WAV, liens de partage, fichiers de projet et code Strudel en sortie |
| **Langues** | Anglais, allemand, espagnol et français |

### Joue en live et garde le résultat

Lance des clips dans l'onglet Live et appuie sur *Enregistrer*. Ce que tu joues arrive dans l'arrangement sous forme de clips, aux mesures où tu l'as entendu ou après ce qui s'y trouve déjà. Tout s'annule en une seule étape.

![Enregistrement dans l'onglet Live : trois clips jouent, un quatrième attend la mesure suivante, avec l'arrangement au-dessus](screenshots/live.png)

### Programme des batteries, essaie des variations

Chaque pas a sa propre probabilité et ses répétitions, chaque ligne son propre volume. Une variation joue aussitôt : *Garder* l'écrit dans le clip, *Annuler* rétablit la tienne.

![Séquenceur pas à pas essayant une variation plus dense d'un rythme 2-step](screenshots/clip-editor.png)

### Écris des mélodies et des accords

Dessine des notes, pose des accords ou tape une progression comme `ii7 V7 I`. La gamme mise en évidence et les notes de tes autres pistes t'aident à rester dans la tonalité.

![Piano roll avec une mélodie principale et ses vélocités](screenshots/piano-roll.png)

<details>
<summary><b>Cinq thèmes</b></summary>

Graphite et quatre autres, dans le menu *Affichage* au-dessus du patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Studio Grey](screenshots/theme-studio-grey.png) | ![Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Vellum](screenshots/theme-vellum.png) | ![Patch Panel](screenshots/theme-patch-panel.png) |

</details>

## Comment ça marche

Un projet est un simple document JSON. Un compilateur en fait un programme Strudel, que le moteur de Strudel joue. Les mouvements du mixeur et des boutons vont directement au moteur : rien ne redémarre pendant que tu les tournes.

```mermaid
flowchart LR
  UI["Interface"] --> P["Projet (JSON)"]
  AI["Agents IA, scripts"] --> P
  P --> C["Compilateur"] --> S["Code Strudel"] --> E["Moteur Strudel"]
  UI -. "faders et boutons, en direct" .-> E
```

## Pensé aussi pour les agents IA

Les mêmes projets peuvent être créés sans navigateur, en ligne de commande ou via un serveur MCP. Comme un agent ne peut pas écouter, `render` mesure le résultat : sonie, saturation, silences et timing, avec un spectrogramme.

```bash
npm run agent -- project new beat.json --name Night
npm run agent -- track add beat.json --name Beat --kind drums
npm run agent -- render beat.json --text
```

Toutes les opérations et la configuration MCP sont dans [Agent access](agent-cli.md).

## Lancer en local

Il te faut [Node.js](https://nodejs.org) 22.

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

| Commande | Effet |
| --- | --- |
| `npm test` | Tests de logique |
| `npm run test:e2e` | Tests dans le navigateur ; lance une fois `npx playwright install chromium` avant |
| `npm run build` | Crée la version finale |
| `npm run tauri:dev` | [Application de bureau](development.md#desktop-app) avec Tauri |

Réalisé avec React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow et Strudel. Le code est expliqué dans [Development](development.md).

## État et retours

Strudel Interface est jeune (0.x) et change souvent. Il est testé automatiquement dans Chromium ; d'autres navigateurs peuvent se comporter autrement. Les projets sont enregistrés dans ton navigateur : exporte les plus importants dans un fichier.

Tu as trouvé un bug ou il te manque quelque chose ? [Ouvre une issue](https://github.com/Beatsex/strudel-interface/issues).

## Licence et remerciements

[GNU AGPL-3.0-or-later](../LICENSE), comme [Strudel](https://codeberg.org/uzu/strudel), sur lequel repose Strudel Interface. Merci aux communautés Strudel et TidalCycles pour le moteur et les packs de samples.
