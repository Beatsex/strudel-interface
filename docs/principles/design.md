# Design principles

Lines marked **(guess)** are read from the code and docs, not confirmed by the maintainer. Correct or delete them.

## Interface

- **It reads like a DAW.** Arrangement, patcher, clip editor, mixer and code panel use the habits of existing DAWs, shortcuts included (FL Studio's F5 to F9 work). **(guess)**
- **Show musical units:** dB for levels, ms or s for times, bars counted from 1.
- **Controls explain themselves** to someone who does not program: tooltips and the hint bar name the control, its value and how to use it, in plain words.
- **Knobs behave alike:** drag, Shift for fine, double-click to reset, right-click for exact entry. Reuse `components/ui/` before drawing a new control.
- **Every action is in the command palette** (`Ctrl/Cmd+K`).
- **View state stays out of the Project.** Zoom, panel sizes, theme and language are per-browser preferences in `localStorage`.

## Look

- **Seven themes, one set of components.** A theme overrides CSS variables in `src/index.css`, including Tailwind's `zinc` and `amber` scales. Components use those variables and scales, so a hard-coded colour breaks a theme. Vellum and Frutiger Aero are light and flip white and black.
- **Text passes WCAG AA** (4.5:1) in every theme on every surface up to `surface-3`.
- **The default theme is flat:** depth comes from lightness steps, and dark surfaces carry no purple accents. **(guess that this is intended for new themes too)**
- **Reduced motion** is honoured.

## Check a change

Look at it at 1440×900 and 1920×1080, in the default theme, and in Vellum and Patch Panel when colours change. The desktop window goes down to 1024×640. How to drive the app: [verify skill](../../.claude/skills/verify/SKILL.md).

## Texts

Write interface texts in English inside `tr('…')` and add the same key to `src/locales/de.json`, `es.json` and `fr.json`. A missing entry silently shows English and no test catches it. German and French run longer than English, so check the layout in one of them. **(guess that German is the one to check first)**
