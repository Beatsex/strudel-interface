# The master section runs behind Strudel, not in its code

The **Master** (soft clipper, stereo width, fader, limiter) is a Web Audio chain between superdough's output and the speakers, set by `project.master`. superdough only has effects per event and per orbit, so there is no Strudel code for a limiter on the whole mix. Playback, WAV export and the agent's `render` all use the same chain (`src/engine/masterChain.ts`).

This is the one place where a **Project** sounds different in the app than its exported code on strudel.cc. The fader is written into the code as `all(x => x.mul(postgain(…)))`, and a comment names the parts that only run in the app.

superdough replaces its output node on every evaluation, so the chain wraps `initializeAudio` of the output to stay connected.

## Considered Options

- **Effects per event on every Track** (`compressor`, `shape`, `postgain`): exports to strudel.cc, but cannot see the sum, so it cannot keep the mix below a ceiling.
- **The browser's `DynamicsCompressorNode`**: no code of our own, but it has no look-ahead ceiling and adds make-up gain, so peaks still get past it.
- **A chain of our own behind superdough**: chosen, because only this keeps the promise "nothing gets louder than the ceiling".
