# Security principles

Rules that every change follows. Lines marked **(guess)** are not confirmed by the maintainer. This file is public: it holds rules, not findings.

## Who uses it

People who make music, many without programming knowledge: in the web app (a static site, no server, no accounts), in the desktop app (Tauri, can read and write files), and agents through the command line and MCP server (Node, on the user's computer). Users cannot be expected to judge whether a file is safe by reading it.

## What matters most

In this order **(guess)**:

1. The user's computer and files (desktop app, command line, MCP server).
2. The user's browser data, above all saved Projects and local samples.
3. Songs opening and sounding as they were saved.
4. The published web app serving only what the repository built.

## Who attacks, and how

- Someone who gets the user to open a **Project file, MIDI file, Ableton Live Set or share link**.
- Someone who publishes a **sample pack** that a Project points to.
- Someone who takes over a **dependency** or another host the app loads from.
- Text that steers an **AI agent** into harmful operation arguments or file paths.

## Rules

- **Everything from outside is untrusted:** Project files, MIDI files, Live Sets, share links, sample manifests, agent arguments.
- **Opening it never runs code the user did not ask for.** This holds in the browser, the desktop app and Node.
- **Project values are data.** Whatever the compiler writes into the program cannot end its string, number or comment and become code. Only the fields meant to hold code (raw code Module, Raw Code Clip, raw chain, Hydra sketch) are code.
- **Validate at the door.** `isValidProjectDocument` checks the outer shape only, so the code that uses a value checks its type and range.
- **A parser for a foreign format is bounded:** it ends with a readable error on a broken or huge file.
- **File access stays where the user pointed:** the desktop app gets only the Tauri permissions a feature needs, and agent operations write only to the paths given.
- **A feature that runs, loads or sends something new** says so in its pull request.

## Accepted risks

- Code a user types themselves runs with the app's rights. That is a feature.
- Projects are stored unencrypted in the browser.
- Default sounds and fonts come from third-party hosts, which see the user's requests. **(guess)**

## Reporting and publishing

The repository is public. Ask the maintainer before an unfixed vulnerability becomes visible in a branch, issue, pull request, commit message or test.
