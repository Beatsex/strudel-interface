## Principles

Read the one that covers your change before making it:

- [Product](docs/principles/product.md): new features, saved Projects, the compiler.
- [Design](docs/principles/design.md): anything visible, including interface texts.
- [Security](docs/principles/security.md): anything that reads files or links, runs code, loads from a host or writes files; and before publishing anything about a weakness.

## Done means checked

Before a pull request, `npm test` and `npm run build` pass, and `npm run test:e2e` too when the interface changed. See the change work in the running app ([verify skill](.claude/skills/verify/SKILL.md)) and report what you checked. One pull request per topic; the maintainer merges.

When a mistake happens twice, write the rule that prevents it into the matching document above.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `Beatsex/strudel-interface` (via `gh`). See `docs/agents/issue-tracker.md`.

### Triage labels

Default five-role vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context layout (`GLOSSARY.md` + `docs/adr/` at repo root). See `docs/agents/domain.md`.
