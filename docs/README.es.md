<div align="center">

<img src="logo.svg" width="88" alt="">

# Strudel Interface

**El DAW modular que escribe código [Strudel](https://strudel.cc).**

Organiza clips, conecta módulos, mezcla en dB y toca en vivo, todo en el navegador. Cada paso se convierte en código legible.

[![Deploy](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml/badge.svg)](https://github.com/Beatsex/strudel-interface/actions/workflows/deploy.yml)
[![Licencia: AGPL v3+](https://img.shields.io/badge/license-AGPL--3.0--or--later-f59e0b)](../LICENSE)
[![Strudel](https://img.shields.io/badge/engine-Strudel-22d3ee)](https://strudel.cc)

[English](../README.md) · [Deutsch](README.de.md) · **Español** · [Français](README.fr.md)

### [▶ Abrir Strudel Interface](https://beatsex.github.io/strudel-interface/)

Sin instalación y sin cuenta.

[Guía de uso](guide.md) · [Atajos](guide.md#keyboard-shortcuts) · [Acceso para agentes de IA](agent-cli.md) · [Desarrollo](development.md)

<sub>Los documentos enlazados están en inglés. La aplicación está disponible en español.</sub>

</div>

<picture>
  <source media="(prefers-color-scheme: light)" srcset="screenshots/theme-vellum.png">
  <img src="screenshots/main.png" alt="Strudel Interface tocando Synthwave Drive: arreglo, patch de módulos, mezclador y código Strudel con las notas que suenan iluminadas">
</picture>

## Por qué Strudel Interface

Strudel hace música con código. Un DAW la hace con clips, controles y faders. Strudel Interface te da las dos cosas a la vez: trabajas como en un DAW y el proyecto es siempre un único programa de Strudel que puedes leer, estudiar y llevarte. Por ejemplo, este bajo:

![Patch de bajo: notas, oscilador cuadrado, filtro y envolvente conectados a la salida de la pista](screenshots/patch.png)

se convierte en este código:

```js
octave_bass: note("<[a1 a1 a2 a1]*4 [f1 f1 f2 f1]*4 [c2 c2 c3 c2]*4 [g1 g1 g2 b1]*4>")
  .s('square').adsr("0.005:0.12:0.4:0.05")
  .lpf(900).lpq(3).lpenv(1.5).ftype('24db')
  .gain(0.8).orbit(2)
```

Las notas se iluminan en el código mientras suenan. Puedes copiar el programa, descargarlo o abrir la canción entera en strudel.cc con un clic.

## Primeros pasos

1. [Abre la aplicación](https://beatsex.github.io/strudel-interface/) y pulsa la barra espaciadora para escuchar la demo.
2. Elige otro de los 18 presets en el menú de proyectos.
3. Haz clic en una pista para ver su patch, o doble clic en un clip para editar sus pasos y notas.
4. Pulsa `Ctrl/Cmd+K` para buscar cualquier acción.

## Funciones

| Área | Qué incluye |
| --- | --- |
| **Arreglo** | Clips en una línea de tiempo por compases con rango de loop, dibujados con sus notas y golpes |
| **En vivo** | Lanza clips y escenas en el siguiente compás y graba la actuación en el arreglo |
| **Patch** | 42 módulos: sintetizadores, samples, herramientas de patterns y efectos, con un LFO para cada control |
| **Secuencias** | Secuenciador por pasos y piano roll, de 1/64 a un compás entero, recto, con puntillo o en tresillos |
| **Variar y comparar** | Prueba una versión más densa, más ligera o a medio tiempo de un clip mientras suena; guarda dos versiones del proyecto como A y B |
| **Mezcla** | Faders en dB, medidores de pico estéreo en dBFS, sidechain, MIDI learn y un canal máster con soft clipper, anchura estéreo y limitador |
| **Sonidos** | Más de 1.300 sonidos para explorar, además de tus archivos de audio y paquetes de samples de Strudel |
| **Visuales** | Gráficos de [Hydra](https://hydra.ojack.xyz) que reaccionan a la música |
| **Importar y exportar** | Entran archivos MIDI y Live Sets de Ableton o carpetas de proyecto completas (notas y mezclador; una carpeta también trae las muestras de Simpler y Drum Rack y los clips de audio; los archivos de sonido que faltan se listan); salen WAV, enlaces para compartir, archivos de proyecto y código Strudel |
| **Idiomas** | Inglés, alemán, español y francés |

### Toca en vivo y consérvalo

Lanza clips en la pestaña Live y pulsa *Grabar*. Lo que tocas queda en el arreglo como clips, en los compases donde lo oíste o después de lo que ya había. Se deshace en un solo paso.

![Grabación en la pestaña Live: tres clips suenan y un cuarto espera al siguiente compás, con el arreglo encima](screenshots/live.png)

### Programa baterías y prueba variaciones

Cada paso tiene su propia probabilidad y sus repeticiones, y cada línea su propio volumen. Una variación suena al instante: *Conservar* la escribe en el clip y *Cancelar* recupera la tuya.

![Secuenciador por pasos probando una variación más densa de un ritmo 2-step](screenshots/clip-editor.png)

### Escribe melodías y acordes

Dibuja notas, coloca acordes o escribe una progresión como `ii7 V7 I`. La escala resaltada y las notas de tus otras pistas te ayudan a no salirte de la tonalidad.

![Piano roll con una melodía principal y sus velocidades](screenshots/piano-roll.png)

<details>
<summary><b>Cinco temas</b></summary>

Graphite y cuatro más, en el menú *Vista* encima del patcher.

| Studio Grey | Night Steel |
| --- | --- |
| ![Studio Grey](screenshots/theme-studio-grey.png) | ![Night Steel](screenshots/theme-night-steel.png) |
| **Vellum** | **Patch Panel** |
| ![Vellum](screenshots/theme-vellum.png) | ![Patch Panel](screenshots/theme-patch-panel.png) |

</details>

## Cómo funciona

Un proyecto es un documento JSON sencillo. Un compilador lo convierte en un programa de Strudel, que el motor de Strudel reproduce. Los movimientos del mezclador y de los controles llegan directamente al motor, así que nada se reinicia mientras los mueves.

```mermaid
flowchart LR
  UI["Interfaz"] --> P["Proyecto (JSON)"]
  AI["Agentes de IA, scripts"] --> P
  P --> C["Compilador"] --> S["Código Strudel"] --> E["Motor de Strudel"]
  UI -. "faders y controles, en directo" .-> E
```

## También para agentes de IA

Los mismos proyectos se pueden crear sin navegador, desde la línea de comandos o con un servidor MCP. Como un agente no puede escuchar, `render` mide el resultado: sonoridad, saturación, silencios y tiempo, además de un espectrograma.

```bash
npm run agent -- project new beat.json --name Night
npm run agent -- track add beat.json --name Beat --kind drums
npm run agent -- render beat.json --text
```

Todas las operaciones y la configuración de MCP están en [Agent access](agent-cli.md).

## Ejecutar en local

Necesitas [Node.js](https://nodejs.org) 22.

```bash
git clone https://github.com/Beatsex/strudel-interface.git
cd strudel-interface
npm install
npm run dev
```

| Comando | Qué hace |
| --- | --- |
| `npm test` | Pruebas de lógica |
| `npm run test:e2e` | Pruebas en el navegador; ejecuta antes una vez `npx playwright install chromium` |
| `npm run build` | Crea la versión final |
| `npm run tauri:dev` | [Aplicación de escritorio](development.md#desktop-app) con Tauri |

Hecho con React, TypeScript, Vite, Tailwind CSS, Zustand, React Flow y Strudel. El código se explica en [Development](development.md).

## Estado y comentarios

Strudel Interface es joven (0.x) y cambia a menudo. Se prueba automáticamente en Chromium; otros navegadores pueden comportarse de otra manera. Los proyectos se guardan en tu navegador, así que exporta los importantes a un archivo.

¿Has encontrado un error o echas algo en falta? [Abre un issue](https://github.com/Beatsex/strudel-interface/issues).

## Licencia y agradecimientos

[GNU AGPL-3.0-or-later](../LICENSE), como [Strudel](https://codeberg.org/uzu/strudel), sobre el que se construye Strudel Interface. Gracias a las comunidades de Strudel y TidalCycles por el motor y los paquetes de samples.
