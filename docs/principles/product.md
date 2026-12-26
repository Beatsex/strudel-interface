# Product principles

Lines marked **(guess)** are read from the code and docs, not confirmed by the maintainer. Correct or delete them.

## Goal

Strudel Interface is a modular DAW in the browser for building, mixing and performing whole songs without programming knowledge. Every Project stays readable Strudel code.

## Principles

- **No code required.** Every musical task has a control. Code is something to read, learn from and take along; typing it is an extra (the raw code Module, Raw Code Clips, Hydra sketches).
- **One Project, one program.** The interface writes a Project (plain JSON), and the compiler turns it into Strudel code. A feature that changes the sound shows up in that code, so it also works on strudel.cc. **(guess)**
- **Compile one way.** The structured data is the source of truth; code is never parsed back into it. See [ADR 0001](../adr/0001-one-way-grid-to-strudel-compilation.md).
- **Old work keeps working.** A saved Project opens after every change and sounds the same. A new field is optional and its absence means the old behaviour. Browser storage keys keep the old `patchcycle.` prefix, because renaming one loses what users saved.
- **The music keeps playing.** Faders and knobs reach the engine live (`ref()`), without re-evaluating the code. Launches wait for the next bar.
- **Edits to the Project can be undone,** one step per gesture. Sample files and A/B Snapshots are outside the history.
- **Four languages.** Every new interface text exists in English, German, Spanish and French.
- **Runs without an account or a server.** The web app is a static site; Projects live in the browser and in files. **(guess that this stays a principle)**
- **Agents get the same Projects.** What the command line and MCP server write opens in the app, and the other way round.

## Words

Use the terms in [GLOSSARY.md](../../GLOSSARY.md), in code, documents and interface texts.
