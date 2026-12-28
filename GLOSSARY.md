# Strudel Interface

A browser-based DAW and modular pattern environment powered by Strudel.

## Language

**Project**:
One song: its **Tracks**, **Clips**, tempo and loop, saved as a single JSON file that the app exports and opens.
_Avoid_: Song, session, document

**Arrangement**:
The multi-track bar/cycle timeline and active loop window that sequences **Clips** across time.
_Avoid_: Timeline, song

**Section**:
A named part of the song (intro, verse, chorus) that starts at a bar of the **Arrangement** and lasts until the next one. It marks and does not change the sound.
_Avoid_: Marker, locator, part, scene

**Track**:
A horizontal strip in an **Arrangement** owning one **Patch**, one mixer strip/orbit, and zero or more **Clips**.
_Avoid_: Channel, lane

**Clip**:
A bar-bounded region on a **Track** that triggers the **Track**'s **Patch**, overrides its pattern via a **Grid** or mini-notation string, or executes raw Strudel code.
_Avoid_: Region, block

**Patch**:
A **Track**'s directed acyclic graph of **Modules** routed into `Track Out`.
_Avoid_: Node graph, chain

**Module**:
A single source, combiner, transform, FX, or output unit inside a **Patch**.
_Avoid_: Node, device

**Master**:
What the whole mix runs through last: soft clipper, stereo width, fader and limiter. Belongs to the **Project**, not to a **Track**, and is no **Module**.
_Avoid_: Master track, main bus

**Automation**:
A line of points over the bars of the Arrangement that moves one setting of a **Track**: volume, pan, a filter, reverb or delay. Belongs to the **Track**, not to a **Clip**.
_Avoid_: Envelope (that is a **Module**)

**Region**:
A stretch of one sound file placed in an audio **Clip**: where it starts in the Clip and in the file, how fast it plays, its pitch and its level. A **Clip** of **Regions** plays through the **Track**'s **Patch**, like a **Grid**, and compiles one-way.
_Avoid_: Slice, event

**Grid**:
Structured note or drum-step data owned by a **Clip** that compiles one-way into Strudel mini-notation.
_Avoid_: Sequence data, MIDI clip

**Lane**:
One sound row of a drum **Grid**: the steps where that sound plays, with optional per-step chance, pitch and length. A **Lane** on a pitched instrument (oscillator, soundfont, wavetable) can hold chords.
_Avoid_: Channel, row, Track

**Modulator**:
A **Module** that carries no sound but moves a parameter of the modules it is wired to: an LFO or a Mod Envelope.
_Avoid_: Automation, controller

**Step Sequencer**:
The drum-oriented editor view for a **Grid**, arranged as **Lanes** across quantized steps, from 1/64 to one bar, straight, dotted or triplet.
_Avoid_: Drum machine, beat grid

**Piano Roll**:
The pitch-oriented editor view for a **Grid**, arranged as chromatic note rows with variable step durations.
_Avoid_: Note editor, melody grid

**Variation**:
A changed copy of a **Clip**'s **Grid** (busier, sparser, half-time, shifted or reversed) that can be heard before it is kept. Not the **Module** of the same name, which changes a pattern inside a **Patch**.
_Avoid_: Fill, randomize

**Snapshot**:
One of two stored versions, A and B, of the open **Project**, kept beside it for comparing by ear.
_Avoid_: Backup, preset, scene

**Take**:
A recorded Live performance: the **Clips** launched and stopped on each **Track**, before it is written into the **Arrangement**. The interface calls it a recording.
_Avoid_: Session, capture

**Operation**:
A named, validated change to or query of a **Project** that an agent runs from the command line or over MCP.
_Avoid_: Command, Tool
