<div align="center">

<img src="logo.svg" width="80" alt="">

# Strudel Interface

**Un DAW modular en el navegador, con el motor de [Strudel](https://strudel.cc).**

Organiza clips, conecta módulos y mezcla en dB. Cada paso se convierte en código Strudel legible.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Licencia: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)

[English](../README.md) · [Deutsch](README.de.md) · **Español** · [Français](README.fr.md)

### [▶ Abrir Strudel Interface](https://beatsex.github.io/strudel-interface/)

Sin instalación y sin cuenta.

[Guía de uso](guide.md) · [Atajos](guide.md#keyboard-shortcuts) · [Acceso para agentes de IA](agent-cli.md) · [Desarrollo](development.md)

<sub>Los documentos enlazados están en inglés. La aplicación está disponible en español.</sub>

</div>

![Strudel Interface tocando Synthwave Drive: arreglo, patch de módulos, mezclador y código Strudel en marcha](screenshots/main.png)

## Primeros pasos

1. [Abre la aplicación](https://beatsex.github.io/strudel-interface/) y pulsa la barra espaciadora para escuchar la demo.
2. Elige otro de los 18 presets en el menú de proyectos.
3. Haz clic en una pista para ver su patch, o doble clic en un clip para editar sus pasos y notas.

## Funciones

| Área | Qué incluye |
| --- | --- |
| **Arreglo** | Clips en una línea de tiempo por compases, rango de loop y una pestaña en vivo para lanzar escenas |
| **Patch** | 31 módulos: sintetizadores, samples, herramientas de patterns y efectos, con un LFO para cada control |
| **Secuencias** | Secuenciador por pasos y piano roll, de 1/64 a un compás entero, recto, con puntillo o en tresillos |
| **Mezcla** | Faders en dB, medidores de pico estéreo en dBFS, sidechain y MIDI learn |
| **Sonidos** | 1.350 sonidos para explorar, además de tus archivos de audio y paquetes de samples de Strudel |
| **Visuales** | Gráficos de Hydra que reaccionan a la música |
| **Importar y exportar** | Entran archivos MIDI; salen WAV, enlaces para compartir y código Strudel |
| **Idiomas** | Inglés, alemán, español y francés, en el menú junto a los temas |

**Conecta módulos para crear un sonido**

![Patch de bajo: notas, oscilador cuadrado, filtro y envolvente conectados a la salida de la pista](screenshots/patch.png)

**Programa baterías**

![Secuenciador por pasos con un ritmo 2-step](screenshots/clip-editor.png)

**Escribe melodías**

![Piano roll con una melodía principal y sus velocidades](screenshots/piano-roll.png)

## Temas

Graphite (imagen de arriba) y cuatro más, en el menú de temas sobre el patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Tema Studio Grey](screenshots/theme-studio-grey.png) | ![Tema Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Tema Vellum](screenshots/theme-vellum.png) | ![Tema Patch Panel](screenshots/theme-patch-panel.png) |

## Ejecutar en local

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

`npm test` ejecuta las pruebas y `npm run build` crea la versión final. Hecho con React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow y Strudel. También hay una [aplicación de escritorio](development.md#desktop-app) y una [línea de comandos con servidor MCP](agent-cli.md) para agentes de IA.

## Licencia

[GNU AGPL-3.0-or-later](../LICENSE), como [Strudel](https://codeberg.org/uzu/strudel), sobre el que se construye Strudel Interface. Gracias a las comunidades de Strudel y TidalCycles por el motor y los paquetes de samples.
