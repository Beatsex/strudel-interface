# Ableton Live and Strudel: what can move, what can sync

> **Checked on 2026-12-24** against Ableton's Live 12 manual, release notes and Link repository, Cycling '74's Live Object Model (LOM) reference, the W3C/WHATWG specs, and the installed packages (`@strudel/core` 1.3.0, `@strudel/midi`, `@strudel/osc` and `superdough` 1.4.0).
>
> **Ableton does not document the `.als` format.** Statements about it are marked:
> - **[obs X]**: observed in a real set saved by Live X. The files were two sets from a user (11.3.11, 11.3.43) and public test files (9.1.7, 10.1.15, 11.1.5, 11.3.3).
> - **[abletoolz]**: from the third-party library [abletoolz 2.2.1](https://pypi.org/project/abletoolz/2.2.1/), whose schema tables say they cover 1,389 sets saved by Live 9.0.1 to 12.4.15.
> - **[inferred]**: our own conclusion, with the reason given.
>
> No set saved by Live 12 has been opened by us.

## The short answer

Notes, tempo and mixer levels move from Live to Strudel almost without loss. Strudel can also reproduce Live's arpeggiator, sample instruments and unwarped audio closely, once the sound files are supplied. Warped audio only works well when a clip is stretched evenly. Live's instruments, plugins and most effect sounds do not move at all. In the other direction, notes go into Live through a MIDI port today, and through MIDI files or WAV stems if we build that. A browser page cannot join Ableton Link by itself, but the desktop app could. For sets built on audio, the best next step is importing the Live project folder: in both user sets, every sample reference points inside that folder.

## 1. From a Live Set to Strudel

"Today" means [`importLiveSet.ts`](../../src/compiler/importLiveSet.ts).

### Time and notes

| In Live | In Strudel | Fidelity | Today |
|---|---|---|---|
| Tempo | `setcpm(bpm / beats per bar)` ([`repl.mjs`](../../node_modules/@strudel/core/repl.mjs)) | Exact | Yes, but rounded to a whole BPM and limited to 30–240; only taken over by an empty project |
| Tempo automation. The tempo is ["just another automated control"](https://www.ableton.com/en/live-manual/12/automation-and-editing-envelopes/); stored as an envelope on the master track [obs 11.3] | One tempo per project | Not | No. Covered only by the general "automation" line in the import list |
| Time signature. Stored as `numerator − 1 + 99 × log2(denominator)`, 4/4 = 201 [abletoolz; obs 9–11] | Cycle length | Exact for one signature | Yes |
| [Signature changes](https://www.ableton.com/en/live-manual/12/arrangement-view/) in the Arrangement | One signature per project | Not | No, and not reported |
| Notes: time, length, key [obs 9–11] | `note()` with weighted steps | Exact on a grid; loose playing is snapped | Yes; falls back to 16ths when no grid fits |
| Velocity | `velocity()`. superdough [multiplies it into the gain](../../node_modules/superdough/superdough.mjs) | Approximate: Live's instruments decide how velocity acts. The user's Simplers have a velocity amount of 0.35 [obs 11.3.11] | Yes for melodies, **no for drums** |
| [Note chance](https://www.ableton.com/en/live-manual/12/editing-midi/) (`Probability`, 0 to 1 [obs 11]) | `degradeBy(1 − p)` ([`signal.mjs`](../../node_modules/@strudel/pattern/signal.mjs)) | Same odds, different rolls | No: every note always plays |
| [Velocity deviation](https://www.ableton.com/en/live-manual/12/editing-midi/) (`VelocityDeviation` [obs 11]) | `velocity(rand.range(a, b))` | Same range, different rolls | No |
| Release velocity, MPE | No counterpart found | Not | No |
| [Grooves](https://www.ableton.com/en/live-manual/12/using-grooves/): a reference clip plus Base, Quantize, Timing, Random, Velocity. The whole reference clip is stored in the set [obs 11.3.43] | `swingBy` ([`pattern.mjs`](../../node_modules/@strudel/pattern/pattern.mjs)) covers plain swing only. Otherwise move each note at import | Approximate; exact if Live's **Commit** is pressed first, which [writes the groove into the notes](https://www.ableton.com/en/live-manual/12/using-grooves/) | No, and not reported |
| Clip loops and start offset | Written out | Exact | Yes |
| Session scenes | `arrange()` | Notes exact, order assumed | Yes, only if the Arrangement is empty |
| Scene tempo and signature (`IsTempoEnabled`, `Tempo` [obs 11.3]) | One per project | Not | No |
| [Follow Actions](https://www.ableton.com/en/live-manual/12/launching-clips/) | `chooseCycles`, `wchooseCycles` | Approximate at best | No |

### MIDI effects

The Arpeggiator matters most, because without it the notes heard are wrong. What each control does is taken from the [MIDI effect reference](https://www.ableton.com/en/live-manual/12/live-midi-effect-reference/). The tags are from the 11.3.43 set.

Strudel's `arp("0 1 2")` picks chord notes by index, wrapping around. It works on notes that [start and end together](../../node_modules/@strudel/pattern/pattern.mjs). Chords whose notes overlap unevenly need to be worked out at import instead.

| Live control (tag) | Strudel | Fidelity |
|---|---|---|
| Style (`Mode`): Up, Down, Converge, … | `arp` with a list of indices | Exact for the fixed styles |
| Style: Chord Trigger | `struct` or `segment` | Exact |
| Style: Play Order | Order of the notes in the clip | Exact if the chord notes start one after another; undefined if they start together |
| Style: Random, Random Other, Random Once | `arp(irand(n))`, `shuffle`, `scramble` | Same character, different notes |
| Rate, synced (`SyncState`, `SyncedRate`) | Steps in the `arp` pattern | Exact, once the index is known (see below) |
| Rate, free in ms (`FreeRate`) | Steps worked out from the tempo | Approximate |
| Gate (`Gate`, % of the rate; can exceed 100%) | `clip(gate / 100)` | Exact |
| Steps and Distance (`TransposeSteps`, `TransposeDistance`) | Further passes with `add(note(distance))` | Exact in semitones |
| Distance in a scale (`TransposeKey`, scale) | `scaleTranspose` | Close |
| Offset (`PatternOffset`) | Rotate the index list | Exact |
| Repeats (`RepeatCount`; default is endless) | Stop the pattern after n passes | Exact |
| Retrigger: Off, Note, Beat (`Retrigger`, `RetriggerInterval`) | Where the index list restarts | Exact if written out as notes |
| Groove (`Groove`) | `swingBy` | Approximate |
| Velocity: Decay, Target (`VelocitySwitch`, …) | `velocity` ramp | Close |
| Hold (`Hold`) | Lengthen the last chord | Close |

**Recommended method:** compute the notes at import instead of generating an `arp()` call. That covers overlapping chords, Offset, Repeats and Retrigger in one place, and the result can be edited in the piano roll.

**What `SyncedRate` 8 and `Mode` 0 mean: not established.** No source we found lists these indices.

- `SyncedRate` has a stored range of 0 to 13, so 14 values [obs 11.3.43]. It is an integer in every version from 9.0.1 to 12.4.15 [abletoolz].
- A guess: if the 14 rates run from fast to slow (1/128, 1/96, 1/64, 1/48, 1/32, 1/24, 1/16, 1/12, 1/8, 1/6, 1/4, 1/3, 1/2, 1), index 8 is **1/8**. Neither the list nor its direction is confirmed.
- `Mode` 0 is probably **Up**, the first style the manual names. Also a guess.
- **How to settle it:** the LOM gives every device parameter a [`value_items`](https://docs.cycling74.com/apiref/lom/deviceparameter/) list with the names in index order. One small Max for Live patch prints both lists. Without Max: save one set with several Arpeggiators, each on a different rate and style, named after its setting.

Other MIDI effects: **Chord**, **Pitch**, **Scale** and **Note Length** are fixed rules that can be computed at import. **Random** keeps its character only. Max for Live MIDI devices cannot be moved. **Today** the import plays the written notes and names the tracks affected, except when the only effect is Velocity, which it does not report.

### Drum Racks and Simpler

| In Live | In Strudel | Fidelity | Today |
|---|---|---|---|
| Drum Rack pad (`ReceivingNote` = 128 − key [obs 11.3.3]) | One lane per sound | Exact trigger | Yes, on default-kit sounds chosen by pad name |
| Choke group (`ChokeGroup`) | [`cut`](https://strudel.cc/learn/samples/) | Close | No |
| The sample itself | A custom sample | Exact, if the file is supplied | No |
| Root key (`RootKey` [obs 11.3.11]) | `note` relative to the sample's base note | Exact | No |
| Transpose (`TransposeKey`, `TransposeFine`) | Added to the note | Exact | No |
| Start and end flags (`SampleStart`, `SampleEnd`, in sample frames) | [`begin`, `end`](https://strudel.cc/learn/samples/) from 0 to 1 | Exact | No |
| Loop | `loop`, `loopBegin`, `loopEnd` | Close; Live's crossfade is missing | No |
| [Classic mode](https://www.ableton.com/en/live-manual/12/live-instrument-reference/): sounds while the key is held | `clip(1)` and ADSR | Close | No |
| One-Shot mode with Trigger: plays to the end | No `clip` | Close; Live's version is monophonic, like `cut` | No |
| Slicing mode | `slice` with a list of positions | Close | No |
| Volume, pan, ADSR, filter | `gain`, `pan`, `adsr`, `lpf` | Close; the filter sounds different | No |
| Voices, glide, LFOs, modulation matrix | Only partly | Approximate | No |

`PlaybackMode` is 0 in all four of the user's Simplers [obs 11.3.11]. That 0, 1, 2 mean Classic, One-Shot, Slicing is inferred from the order in the manual.

### Audio clips

The [LOM](https://docs.cycling74.com/apiref/lom/clip/) lists the warp modes as 0 Beats, 1 Tones, 2 Texture, 3 Re-Pitch, 4 Complex, 5 REX, 6 Complex Pro. The numbers in `.als` files appear to be the same [inferred: 0, 1, 2 and 4 seen].

Strudel's tools all work on playback speed:

- `fit`, `loopAt` and `splice` [set `speed`](../../node_modules/@strudel/core/controls.mjs), so the **pitch moves with the length**, like Live's [Re-Pitch](https://www.ableton.com/en/live-manual/12/audio-clips-tempo-and-warping/) mode.
- `stretch` is a [phase vocoder that shifts pitch](../../node_modules/superdough/worklets.mjs), not length. Together with `speed` it gives real time-stretching. At speed *r*, the pitch is restored by `stretch(1/r − 1)` for *r* < 1 and `stretch(4 × (1/r − 1))` for *r* > 1, because the processor quarters negative values. Our Pitch Shift module already uses this scale.

| In Live | In Strudel | Fidelity |
|---|---|---|
| Warp off | Play the file at `speed(1)` from the clip's bar | Exact while the project keeps the tempo |
| Warp on, evenly stretched, Re-Pitch | `speed` | Exact |
| Warp on, evenly stretched, any other mode | `speed` and `stretch` | Same timing. The sound differs: Live uses [several grain methods](https://www.ableton.com/en/live-manual/12/audio-clips-tempo-and-warping/) |
| Many warp markers | One slice per marker section | Timing right; clicks and phase jumps possible |
| Pitch (`PitchCoarse`, `PitchFine`) | `stretch` when warped, `speed` when not | Close |
| Clip gain (`SampleVolume`) | `gain` | Exact |
| Fades, clip envelopes | `attack` and `release`; envelopes not | Partly |
| Reverse | `speed(-1)` | Exact; Live writes a new file for it, not checked |

**Even stretching is the normal case in the user's files.** 27 of their 31 audio clips have only two warp markers, which means one constant ratio. The others have 86, 25, 25 and 3. Several warped clips already sit at the project's own tempo and need no stretching [obs 11.3.11, 11.3.43]. The 31 include recorded takes that are not in use.

A caution: for unwarped clips the loop fields count seconds of the source file, not beats, and pitch changes the speed. Both sets agree: 1.924 s at +2 semitones fills 4 beats at 140 BPM, and 9.725 s at −12 semitones fills 59 beats at 182 BPM [obs 11.3.11, 11.3.43].

**Today** audio clips are only counted and reported.

### Mixer, automation, effects

| In Live | In Strudel | Fidelity | Today |
|---|---|---|---|
| Track volume, a linear factor [obs 11: 1 at 0 dB] | `gain`, linear by default | Exact | Yes |
| Pan | `pan` | Close; pan laws not compared | Yes |
| Mute, group volume and mute | Mixer | Exact | Yes |
| Solo | Mixer | Exact | No |
| [Sends](https://www.ableton.com/en/live-manual/12/mixing/) and return tracks | `room` and `delay` per orbit | Approximate: only reverb and delay exist as sends | No. A send of 0.000316 (−70 dB) means "off" [obs 10, 11] |
| Automation (`AutomationEnvelope`, linked to a parameter by id) | Signals such as `saw.range(a, b).slow(n)`, or a list of values | Approximate: most controls are read once per note | No, reported |
| Auto Filter | `lpf`, `hpf`, `bpf`, `lpq`, `lpenv`, LFO | Close | No |
| Delay, Echo | `delay`, `delaytime`, `delayfeedback` | Close; no filter in the feedback path | No |
| Reverb, Hybrid Reverb | `room`, `size`, or `ir` with an impulse response | Approximate | No |
| Compressor, Glue Compressor | `compressor`; sidechain as `duck` | Approximate | No |
| Saturator, Overdrive, Amp, Pedal | `shape`, `distort` with its curves | Approximate | No |
| Redux | `crush`, `coarse` | Close | No |
| Phaser-Flanger, Chorus-Ensemble | `phaser`, our Chorus and Flanger | Approximate | No |
| Auto Pan-Tremolo | `tremolo`, `pan` with a signal | Close | No |
| Shifter | `stretch` in pitch mode | Approximate | No |
| Limiter, Utility | Master limiter, `gain`, stereo width | Close | No |
| EQ Eight, EQ Three, Channel EQ | Only the three filters | Not | No |
| Multiband Dynamics | Our OTT module (fixed character) | Approximate | No |
| Corpus, Resonators, Vocoder, Roar, Spectral, Looper | None | Not | No |
| Racks with macros, plugins, Max devices | None | Not | No |

Effect names are from the [audio effect reference](https://www.ableton.com/en/live-manual/12/live-audio-effect-reference/). The pairings are our judgement by function; none was compared by ear.

### Live 12

Expected to work, not tested. Live 12 renamed `MasterTrack` to `MainTrack` and `IsSongTempoMaster` to `IsSongTempoLeader` [abletoolz]; the importer handles the first and does not use the second. Live 12 also added note probability **groups** [abletoolz], which the importer ignores. The arpeggiator tags are the same, plus `UseCurrentScale` and some compatibility switches from 12.2.6 on [abletoolz].

## 2. Importing the sound files

### How a set points to its files [obs 11.3.11, 11.3.43]

Each `FileRef` holds an absolute `Path`, a `RelativePath`, a `RelativePathType`, the file size and a checksum.

| `RelativePathType` | Meaning | In the user's sets |
|---|---|---|
| 3 | Inside the project folder [abletoolz] | **All 35 sample references** |
| 1 | Absolute path only [abletoolz] | Presets, no samples |
| 5 | A Pack or Live's own library [inferred: every one seen points there] | Devices and presets, no samples |
| 0 | Empty or unknown | A few entries, no samples |

The 35 samples sit in `Samples/Imported`, `Samples/Recorded` and `Samples/Processed/Consolidate`. If a set uses files from elsewhere, Live's [Collect All and Save](https://www.ableton.com/en/live-manual/12/managing-files-and-sets/) copies them into the project folder first. That is the one instruction users would need.

**Matching:** use `RelativePath` from the folder that contains the `.als`. If that fails, use file name plus `OriginalFileSize`. The checksum method is not documented.

**Privacy:** the absolute path usually contains the user's account name. It should never be stored in a project or shown.

### What the browser can read

A web page cannot open a path by itself. The user has to hand over the folder:

| Way | Notes |
|---|---|
| Drop the folder | [`webkitGetAsEntry()`](https://developer.mozilla.org/en-US/docs/Web/API/DataTransferItem/webkitGetAsEntry) returns folders too. It must be called **during** the drop event |
| Folder picker with [`webkitdirectory`](https://developer.mozilla.org/en-US/docs/Web/API/HTMLInputElement/webkitdirectory) | Every file comes with its relative path. Fits the existing file input |
| [`showDirectoryPicker()`](https://developer.mozilla.org/en-US/docs/Web/API/Window/showDirectoryPicker) | Marked experimental, needs a secure page. Not needed here |
| Desktop app | Its open dialog already supports folders; ours is set to files only ([`openFile.ts`](../../src/platform/openFile.ts)) |

### Formats

Live reads [WAV, AIFF, AIFF-C, FLAC and OGG Vorbis, and imports MP3 and M4A](https://www.ableton.com/en/live-manual/12/managing-files-and-sets/). `decodeAudioData` decodes whatever the browser recognises by [sniffing the content](https://www.w3.org/TR/webaudio/).

We tested the installed Chromium 159 with generated files:

| Decodes | Does not |
|---|---|
| WAV 16 bit, 24 bit and 32-bit float; FLAC; MP3; OGG; M4A | **AIFF and AIFF-C** (`EncodingError`) |

The sniffing standard [does list AIFF](https://mimesniff.spec.whatwg.org/), so this is a missing decoder. Safari and Firefox were not tested. The user's samples are all WAV or MP3. AIFF would need a small converter, since uncompressed AIFF differs from WAV mainly in header and byte order.

[`openFile.ts`](../../src/platform/openFile.ts) already treats `.aif` as audio, so choosing an AIFF sample today probably fails in Chrome.

## 3. From Strudel to Live, and playing together

### Routes

| Route | What moves | State | Limits |
|---|---|---|---|
| MIDI notes through a port | Notes, velocity, and gain as velocity | **Works today** (*Output* panel) | Needs a virtual port between the programs. strudel.cc [names the IAC Driver on Mac and Midi Through on Linux](https://strudel.cc/learn/input-output/) |
| MIDI controllers | CC, pitch bend, aftertouch, program change ([`midi.mjs`](../../node_modules/@strudel/midi/midi.mjs)) | In Strudel, not in our UI (reachable with custom code) | One value per event, no smooth curve |
| MIDI clock | Tempo, start, stop | In Strudel, not in our UI | See "Sync" |
| OSC | All controls as messages | *Output* panel, for SuperDirt | Goes through a [helper program](../../node_modules/@strudel/osc/server.js) (WebSocket 8080 to UDP). Live itself has no OSC input we found; a Max device with [`udpreceive`](https://docs.cycling74.com/reference/udpreceive/) can listen |
| MIDI file | Notes per track; the format also carries tempo | Not built | Live [imports MIDI files](https://www.ableton.com/en/live-manual/12/managing-files-and-sets/) from the browser or the Create menu |
| WAV per track | The finished sound | Whole mix today, stems not built | Our WAV is [16 bit at 48 kHz](../../src/engine/renderWav.ts); Live reads that |
| Writing an `.als` | Everything we can express | Not recommended | Undocumented format. Every Live version could reject it |

MIDI needs [a secure page and permission](https://developer.mozilla.org/en-US/docs/Web/API/Web_MIDI_API). The desktop app has its own MIDI access ([`midi.rs`](../../src-tauri/src/midi.rs)) but only opens existing ports.

### Sync

**MIDI clock: Strudel leads, Live follows.** Live [accepts MIDI clock](https://www.ableton.com/en/live-manual/12/synchronizing-with-link-tempo-follower-and-midi/), follows its tempo, and has a delay setting to line the two up.

- MIDI clock needs 24 ticks per quarter note, so a 4/4 bar needs `midicmd("clock*96")`. The [Strudel docs example](https://strudel.cc/learn/input-output/) uses `clock*48`, which fits a bar of two quarter notes.
- Strudel [sends MIDI Start by itself](../../node_modules/@strudel/midi/midi.mjs) for every event at the very beginning of cycle 0, and Stop when playback ends. No song position is sent, so starting in the middle of a song will not line up.
- Timing accuracy was not measured.

**Live leads, Strudel follows.** Strudel's MIDI input has no clock handling that we found. This would be our own work.

**Ableton Link:**

- A web page cannot do it alone. Link finds other programs by [UDP multicast](https://github.com/Ableton/link/blob/master/include/ableton/discovery/IpInterface.hpp) (224.76.78.75, port 20808). Pages have no such access; the proposed [Direct Sockets](https://wicg.github.io/direct-sockets/) are limited to isolated apps.
- The desktop app could. [Link's own list](https://ableton.github.io/link/) names a Rust binding (`rusty_link`), and our desktop app is written in Rust.
- Link is [GPLv2 or later, or a paid licence](https://github.com/Ableton/link/blob/master/README.md). GPLv2-or-later can be used under GPLv3, which is compatible with AGPLv3; confirm before shipping.
- Link shares tempo, beat and phase, and optionally start/stop and song position. Changing tempo from both sides suits it better than MIDI clock.

### Building inside Live

| Route | What it can do | Catch |
|---|---|---|
| **Max for Live** | The [LOM](https://docs.cycling74.com/apiref/lom/) can set the tempo, create tracks, [create MIDI clips in the Arrangement](https://docs.cycling74.com/apiref/lom/track/), [add notes with probability and velocity deviation](https://docs.cycling74.com/apiref/lom/clip/), create audio clips from a file, and replace Simpler's sample | Needs [Suite, or Standard with the add-on](https://www.ableton.com/en/live-manual/12/max-for-live/) |
| **Extensions SDK** (new) | [JavaScript tools on Node.js](https://www.ableton.com/en/live/extensions/) that work with tracks, clips, MIDI, devices and tempo, and can connect to external services. Ableton's own, and closest to our code | [Public beta](https://ableton.github.io/extensions-sdk/), Live 12 **Suite** 12.4.5 beta or later only. Runs once per right-click, so no live sync. The API documentation needs a beta login and was not read |
| **Remote Scripts** | Third-party tools use Python scripts in Live | No official documentation found |

Either of the first two would also give a **supported** way to read a set: a tool inside Live could write out exactly what the importer needs, without guessing at the file format.

## 4. What to build next

1. **Import the Live project folder.** Match samples by relative path; give Simpler and one-shot tracks their real sound; place unwarped and evenly stretched audio clips. All 35 sample references in the user's sets can be matched this way.
   *Main risk:* stretched audio. Long, warped recordings may sound worse than in Live, and Strudel starts a sample per event, so jumping into the middle of a long clip needs care. Start with Simpler samples and short clips.
2. **Work out the Arpeggiator at import**, then Chord, Pitch, Scale and Note Length.
   *Main risk:* the unknown meaning of `SyncedRate` and `Mode`. One test set or one Max patch settles it. Do not ship the guess.
3. **Close the silent gaps in today's import.** Keep drum velocity, note chance and decimal tempo; report grooves, tempo changes and signature changes.
   *Main risk:* low. Drum velocity needs a place in the step sequencer.
4. **Export for a DAW:** one MIDI file and one WAV per track.
   *Main risk:* tracks that share reverb or duck each other sound different when rendered alone.
5. **MIDI clock switch in the Output panel.**
   *Main risk:* unsteady browser timing. Measure against Live first.
6. **Link in the desktop app.**
   *Main risk:* only desktop users benefit, and Strudel's scheduler has to follow an outside clock.

Not recommended: writing `.als` files, or building on the Extensions SDK before it leaves beta.

## Not verified

- Any set saved by Live 12.
- The meaning of the `SyncedRate`, `Mode` and `PlaybackMode` numbers.
- How close any effect or time-stretch sounds to Live. Nothing was compared by ear.
- MIDI clock accuracy, and AIFF in Safari and Firefox.
- Ableton's help centre, including its page on virtual MIDI ports, refused automated access.
- The Extensions SDK's actual functions.
