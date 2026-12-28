# User guide

Every part of Strudel Interface in detail. New here? Start with the [README](../README.md).

## Arrange

Tracks and clips on a bar grid with a draggable loop range. Each clip draws its notes or drum hits, so you can read the song at a glance. Double-click a lane to add a clip, drag its right edge to resize it. Click or drag on the bar ruler to move the playhead, even while playing. Right-click a bar on the ruler to start a **Section** there (intro, verse, chorus): click its name to jump to it, right-click it to rename it, remove it or select its bars. Ctrl/Cmd + mouse wheel zooms the timeline around the pointer (or use the − / + buttons and `Ctrl/Cmd + =`, `-`, `0`), and *Fit* shows all bars at once. A Live tab turns the same clips into a scene launcher with next-bar quantised launches. With Live mode on, its *Record* button writes what you launch and stop into the arrangement until you press it again, stop playback or jump to another bar. The recording goes to the bars where you heard it if they are free, and behind your existing clips otherwise; from there one click puts it in their place.

**Linked clips** share their content: *Duplicate linked* (clip bar or right-click menu with Shift) makes a copy, and editing one edits all of them. They carry a link mark. *Make unique* separates one without changing how it sounds. A plain duplicate or paste is always a copy of its own.

**Automation** moves a track setting over the song: volume, pan, low-pass filter, high-pass filter, reverb or delay. Open a track's lane with the curve button next to *Solo*, pick the setting, and click to add points; drag a point to move it, double-click to remove it. Volume follows the line smoothly, below the track fader. The other settings are read at the start of each note, so a held note keeps its value until the next one (an audio clip starts a new note every bar). Where a lane exists it replaces the knob or module value for that setting. The lane list also offers the knobs of the track's modules; a lane there replaces the knob and any LFO on it, and is read at the start of each note. Moving or copying a clip takes the points over it along (a module knob's only to a track with that module). Points also move along when you insert, delete or duplicate bars, and do not play in Live mode.

![Live tab recording launched clips, with the arrangement above](screenshots/live.png)

## Patch

Each track is a small patch of modules: sources (notes, drums, chords, synth voice, sampler, raw code), pattern transforms (speed, euclid, scale, groove, variation, time window for zoom, loop and step), and effects (filter with 24 dB and ladder models, wobble filter, DJ filter, envelope, tempo-synced delay, reverb, drive, waveshaper, phaser, trance gate, transient shaper, pitch shift, colour, sidechain duck, OTT squash, compressor, chorus, flanger, stereo placement, note length and level, pitch envelope and vibrato). More modules shape particular synths (FM operators, wavetable motion, ZzFX) or the rhythm (stutter, shuffle, scramble, off-beat).

An **LFO** is a module of its own, wired by a dashed cable to whatever it moves: click `~` next to a knob, or add one and choose a module. Drag its wave up and down for depth and sideways for phase, pick a shape and a length from 1/32 to 8 bars or in Hz. One LFO can move several modules, including volume and pan at Track Out. It moves while a note sounds where Strudel can do that; the rest, such as delay time, and the random shapes are read once per note and marked *per note*. A **Mod Envelope** works the same way, once for every note. Click a knob's value to type an exact one, double-click the knob to reset it. Drag a cable end to another port to rewire it, or onto empty canvas to unplug it. Modules have a preview button.

The *Delay* has two modes. *Send* echoes the finished sound, in time with the beat or in seconds. *Repeats* plays up to eight echoes as notes of their own, which can jump from side to side, get darker, or climb and fall in pitch. These echoes end with the clip, and a low-pass placed after the delay overrides *Darken*. The *Reverb* sets size, damping, the tone at the end of the tail and how slowly it swells up. Type the name of any sample under *Room sound* and that sample becomes the room. Both start from named settings such as *Dub echo*, *Ping-pong*, *Plate* or *Cathedral*.

The Synth Voice has pulse width with PWM, vibrato, a pitch envelope, noise and FM envelope, and starting sounds like *Wide pad*, *Zap bass*, *PWM strings*, *Reese bass*, *Electric piano* or *FM bell*, and shows only the controls the chosen sound reacts to.

## Edit clips

A drum step sequencer with steps from 1/64 to a whole bar, straight, dotted or triplet, plus probability, random choice, repeats, and per-lane volume and mute. Above the pads, *Loudness* sets how loud each hit is by dragging across them, and *Rolls* turns a hit into 2, 3 or 4. *Humanize* varies the loudness of the selected notes (or all), or of a drum lane, and raises or lowers them together; it is tried out until you keep it. *Strum* lets the notes of each chord start one after the other, upwards or downwards, as wide as you set; *No strum* puts them back together. Open a drum lane in the piano roll to tune its hits, or add a synth lane (sawtooth, square, triangle, sine, supersaw, pulse) to play a short synth line inside a drum clip (stack notes on one step for a chord, which shares one length); the roll previews notes with the lane's own sound. The piano roll has Draw, Paint, Select, Slice and Chord tools, the same step lengths (changing them leaves notes where they are), a velocity lane, scale highlighting and 1, 2 or 4 bar loops. Ctrl/Cmd + mouse wheel over the grid (or *Rows* in the toolbar) changes the row height. Double-click a clip and it opens straight in the editor. A clip in *Track Patch* mode plays the patterns written in the patch; a *Grid* clip starts as a copy of them and then has its own steps, still played through each source's bank and effects. Drag a sample from the browser onto a pad to put it there, onto a lane to swap its sound, or beside the lanes to add one. The roll's *Change* menu reverses the selected notes (or all of them), flips them upside down, plays them at double or half speed, stretches them legato, or fits them to the highlighted scale. *Roll the dice* puts a new drum beat, melody or bassline into a grid clip, the notes in the scale picked next to *Scale* (C minor without one); it is tried out like a variation. The *Variation* menu tries a busier, sparser, half-time, shifted or reversed version of the grid while the music plays; *Keep* writes it into the clip, *Cancel* or leaving the clip drops it. Drop a MIDI file anywhere in the window, or open one with the project files, to add its parts as tracks you can edit; an empty project also takes its tempo and time signature.

![Step sequencer editing a drum clip](screenshots/clip-editor.png)

![Piano roll with a lead melody and velocity lane](screenshots/piano-roll.png)

## Mix

Faders read in dB with 0 dB at unity and +6 dB of headroom, plus pan, mute, solo and stereo peak meters in dBFS. The meters show each track's real output, after its reverb, delay and sidechain; the number on top holds the highest peak since Play (click to reset).

The *Master* strip on the right is the last thing every track runs through, in this order: soft clipper, stereo width, master fader, limiter. The limiter is on from the start and lets nothing past its ceiling of −0.3 dB; the bar below it shows how far it turns the mix down. *More* opens the soft clipper, the width and the limiter's settings; it lights up when one of the first two is in use. WAV export and the agent's `render` use the same strip. Strudel itself has no effects for the whole mix, so on strudel.cc you hear the master fader but not the other three. With the option that gives each orbit its own outputs, only the fader works.

The *View* menu shows master meters (Alt+M) with a choice of presets: all meters, waveform, large spectrum or large stereo field. Envelope times show in ms or s. Faders and knobs respond to MIDI learn, and changes apply while the music plays.

## Find sounds

Browse and search the more than 1,300 sounds in the default sample packs, preview them, and copy their names. Add your own audio files or any Strudel sample pack (`github:user/repo` or a `strudel.json` URL). Your files are kept in this browser with the projects that use them; share links and exported JSON leave the audio out, so a project opened elsewhere shows them as missing until you add them again.

![Sample browser searching for 909 sounds](screenshots/samples.png)

## Bring in MIDI files and Live Sets

Drop a MIDI file (`.mid`) or an Ableton Live Set (`.als`, Live 9 and later) anywhere in the window, or press Ctrl+O. Every part with notes becomes a track with clips you can edit, and Ctrl+Z takes them away again. An empty project also takes over the tempo and time signature.

From a Live Set come the notes with their loops, track names, volume, pan and mute, including those of groups. The Arrangement counts; if it is empty, the Session scenes are placed one after another. Drum racks play the default kit by the names of their pads, so does a single drum sample by its track's name, and other tracks get a similar sound chosen by the track's name. Instruments, effects, sends, automation and audio clips stay in Live; a list shows what was left out after the import.

You can also drop or choose (*Projects* → "Open Live project folder…", or the same entry in the command palette) the whole Live project folder. The Set in it is imported, and the sound files it points to are looked up in the folder; those that are missing are listed by name, so you can use Collect All and Save in Live and import again. Samples in Simpler and on Drum Rack pads play in the app and are kept in this browser like your own audio files: with their tuning, start and end, loop, envelope, level and choke groups. An instrument with several samples uses the first one. Audio clips arrive too, at their place in the Arrangement with their start point, length, loop, pitch and level. Unwarped clips keep their own speed; warped ones follow the tempo, and keep their pitch except in Re-Pitch mode. Stretching is not Live's: listen for seams between bars. Clips with uneven warp markers are named, because their timing may drift. The Clip Editor lists what such a clip plays; fades and clip envelopes stay in Live.

## Read and keep the code

The Strudel panel shows the code for the whole project as you work. The selected clip's part is marked, and notes light up as they sound. Copy it, open it on strudel.cc, save projects in the browser (`Ctrl/Cmd+S`), or share a song as a link. The waveform button next to Save in the top bar exports the loop range as a WAV file. The arrow beside it saves each track as its own WAV file (a ZIP), or the notes and drum hits as a MIDI file with tempo, time signature and track names. Track files ignore mute and solo and do not add up exactly to the mix, because each passes the limiter on its own.

The *A* and *B* buttons above the deck hold two versions of the project to compare by ear. Pressing an empty one stores the current version, pressing a filled one switches to it without stopping the music, and the button beside them replaces a stored version. *Changed* means that what you hear is stored as neither. Name, samples and loop range are shared by both. Both versions are kept with projects saved in the browser; share links and exported JSON leave them out.

## Hydra visuals

In the Strudel panel, open *Output* and pick *Hydra* under Visuals. Start from a sketch, add effects from the menu, or write your own [Hydra](https://hydra.ojack.xyz) code. `H("1 2 4")` steps through values in time with the music, and `a.fft[0]` to `a.fft[3]` follow it from bass to highs. On strudel.cc, `a.fft` listens through the microphone instead.

## Piano roll chords

- **Tools:** `P` / `B` / `E` / `C` / `K` pick Draw, Paint, Select, Slice and Chord.
- **Chord tool:** stamps a major, minor, seventh, sus, diminished, augmented or power chord on the pitch you press. Drag right to stretch the whole chord.
- **Scale chords:** with a Scale highlight set, *Scale triad* and *Scale 7th* stack the scale's own notes. Pressing the 2nd degree of C major stamps D minor; a pitch outside the scale stamps nothing.
- **Inversions:** root position, 1st, 2nd, and 3rd for four-note chords. An inversion moves the lowest tones up an octave; near the top of the roll the whole chord drops an octave instead, so the voicing stays intact.
- **Progressions:** with a Scale highlight set, type `I V vi IV`, `ii7 V7 I` or `1 6 4 5` and press *Stamp bar* or Enter. Case is ignored, a trailing `7` makes a seventh, and `*2` to `*8` gives a chord a longer share: `I*2 V vi IV`. Chords use the chosen inversion and start on the octave picked in the *Root* menu (the lowest by default).
- **Span:** in a clip of several bars, the *Span* menu spreads the progression over all bars (*Stamp clip*). A chord that crosses a bar line is struck again at it.
- **Replace** (on by default) clears the bar first, as one undo step: notes starting in it are removed, and an earlier note is shortened to end at the bar start. Untick it to stamp on top of what is there; tones that already sound are left alone.

Chord type, inversion and progression settings are remembered between sessions.

## Presets

23 demo projects to play, take apart and build on. Each is a full arrangement of three to five tracks with its own patches, so the project menu is also a quick tour of the modules.

| Preset | BPM | What it shows |
| --- | --- | --- |
| Midnight Electro | 124 | 24 dB acid bass, pluck arp that follows the chords, pattern and code clips |
| Polyrhythm Techno | 132 | Five over sixteen rims, euclidean FM percussion, ladder-filter acid line ducked by the kick |
| Ambient Chords | 88 | Phased pad, glass-key melody over four chords |
| Lo-Fi Study Beat | 82 | Swung drums with ghost snares, tape crush, Rhodes ii-V-I, walking bass and pluck |
| Deep House Night | 122 | House groove with shaker accents, syncopated stabs, pad ducked by the kick |
| Liquid Drum & Bass | 174 | Two-step break with ghost notes, wobble-filtered Reese bass, strings |
| Trap 808 | 140 | Triplet hat rolls, 808 sub with pitch drop, music box hook |
| Synthwave Drive | 100 | DMX drums with tom fill, octave bass, pulse arp and lead melody |
| Dub Techno Haze | 118 | Phased chord stabs into long synced echoes |
| Ambient Drone | 70 | Pad, choir and a slow celesta melody, no drums |
| Big Beat Breaks | 130 | Break with ghost snares and stutter fill, waveshaper bass, vowel lead |
| Minimal Techno | 128 | Euclidean rims, FM bleeps, rolling bass ducked by the kick |
| UK Garage 2-Step | 132 | Swung 909 two-step, electric piano stabs, deep sub, vibraphone hook |
| Afro Polyrhythms | 120 | Tom call over euclid 7/12, son clave, kalimba, log bass |
| Neo Soul Session | 88 | Laid-back kit, Rhodes comping with a soft gate, finger bass, sax |
| Chiptune Quest | 150 | Bitcrushed drums, pulse lead with an answering phrase, fast arp |
| Roots Dub | 75 | One drop with triplet hats, guitar skank, dub bass, melodica |
| Industrial EBM | 125 | TR-505 metal, hard-clipped sequencer bass, hoover hits |
| Disco Funk | 116 | Four sections: octave bass, scratch guitar, a string swell that opens, brass hits |
| Reggaeton Sunset | 94 | Dembow beat, 808 sub, marimba hook, a bridge that builds into the chorus |
| Amapiano Nights | 112 | Shakers, jazz keys, log drum entering halfway, flute call |
| Boom Bap Cipher | 90 | Swung MPC beat with a fill, dusty piano chops, upright bass, vibes hook |
| Psytrance Ascent | 142 | Rolling triplet bass, acid arp, a break with a snare roll into the drop |

Loading a preset replaces the open project; save your own work in **Projects** first. Every preset track is also listed under *Factory chains* in the patcher's **Presets** menu, so you can drop it into another project.

## Keyboard shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / stop |
| `Home` / `←` / `→` | Go to start / back one bar / forward one bar |
| `L` | Toggle loop |
| `T` | Tap the tempo (the **Tap** button next to BPM does the same; windows under 1280 px wide hide it) |
| `1` / `2` | Show patcher / clip editor |
| `M` | Toggle mixer |
| `C` | Toggle code panel |
| `[` / `]` | Previous / next track |
| `Ctrl/Cmd+B` (or `D`) | Duplicate the selected clip |
| `Delete` | Delete the selected clip, module or cable |
| `Ctrl/Cmd+S` | Save the project in this browser |
| `Ctrl/Cmd+O` | Open a project from a file (native Open dialog in the desktop app) |
| `Ctrl/Cmd+Shift+S` | Save the project to a file (native Save dialog in the desktop app) |
| `Ctrl/Cmd+K` | Command palette (every action, searchable) |
| `Ctrl/Cmd+=` / `-` / `0` | Zoom the timeline in / out / back to 100% |

FL Studio users also get `F5` (patcher), `F6` / `F7` (step sequencer / piano roll) and `F9` (mixer).

Panel dividers can be dragged, or focused and moved with the arrow keys; double-click resets them.
