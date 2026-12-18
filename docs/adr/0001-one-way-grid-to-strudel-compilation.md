# One-way compilation from Grid to Strudel mini-notation

A **Clip** edited visually stores structured **Grid** data as its source of truth and compiles one-way into Strudel mini-notation, rather than parsing arbitrary mini-notation bidirectionally. Arbitrary Strudel mini-notation supports nested polyrhythms, Euclidean operators, and stochastic transforms (`?`, `*3`, `<...>`) that cannot round-trip cleanly into a fixed step grid without data loss. Users who want full textual notation use a one-way "Eject to Pattern" action on the **Clip**.

## Considered Options

- **Bidirectional mini-notation sync**: Rejected because round-tripping arbitrary Strudel syntax through a 16-step grid either breaks on valid expressions or silently discards rhythm modifiers.
- **Structured Grid with one-way compile + optional initial seed**: Chosen for lossless visual editing while keeping a clean escape hatch into raw mini-notation or raw Strudel code.
