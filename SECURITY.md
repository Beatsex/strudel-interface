# Security Policy

Strudel Interface is maintained solely by [@Beatsex](https://github.com/Beatsex).

## Supported Versions

Strudel Interface is currently pre-1.0 (`0.x`) and developed continuously on `main`. Only the latest `main` branch and the live web app built from it receive security fixes.

| Version | Supported |
| --- | --- |
| `main` (latest) | Yes |
| Older commits / builds | No |

## Reporting a Vulnerability

**Do not open a public issue, pull request, or commit for an unfixed vulnerability.**

Report vulnerabilities privately through GitHub's private vulnerability reporting:

- **[Report a vulnerability](https://github.com/Beatsex/strudel-interface/security/advisories/new)**

Please include:

- Which surface is affected (web app, Tauri desktop app, or agent CLI / MCP server).
- Steps to reproduce, ideally with a minimal Project JSON, MIDI/Live Set file, or share link.
- The impact you observed or expect.

Because this is a single-maintainer project, responses are best-effort. Please wait for confirmation and a fix before disclosing details publicly.

## Scope

Security rules for the codebase live in [docs/principles/security.md](docs/principles/security.md).

**In scope:**

- Opening an untrusted Project file, MIDI file, Ableton Live Set, share link, or sample manifest causing unintended code execution.
- Compiler code injection through Project data fields (outside explicit raw code fields).
- File-access escapes in the Tauri desktop app or unintended file writes / path traversal in the agent CLI or MCP server.
- Unbounded parsing or crashes on malformed input files.

**Out of scope (accepted risks):**

- Code that a user intentionally types into raw code fields (raw code Module, Raw Code Clip, raw chain, or Hydra sketch).
- Unencrypted storage of Projects in the browser.
- Network requests to third-party hosts for default sounds and fonts.
