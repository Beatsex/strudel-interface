> Zweite Research-Quelle (deutsch, Stand Dezember 2026), ergänzt [`strudel.md`](./strudel.md). Die Diagramme liegen unter [`img/`](./img/).

# **Strudel.cc: Technische Architektur, Patterns und Live-Coding-Syntax im Browser**

**Strudel** (strudel.cc) überträgt das rein funktionale reaktive Programmiermodell der Live-Coding-Sprache **TidalCycles** vollständig in natives JavaScript und den Webbrowser  
1  
. Im Kern ist ein Strudel-Pattern kein statisches Array aus MIDI-Noten oder Step-Sequencer-Ticks, sondern eine opake, reine Funktion, die ein rationales Zeitintervall (TimeSpan) auf eine Menge zeitlich verorteter Ereignisse (Hap) abbildet  
3  
. Durch AST-basierte Code-Transpilierung (@strudel/transpiler), einen mit Peggy generierten Mini-Notation-Parser (@strudel/mini) und die eigene Web-Audio-Engine superdough lassen sich polyrhythmische Arrangements, FM- und Wavetable-Synthese, Inline-Visualisierungen sowie WebMIDI-, OSC- und Hydra-Pipelines direkt im Browser-REPL oder modular in eigenen Web-Applikationen programmieren  
3  
.  
Die Entwicklung erfolgt seit der Archivierung des ursprünglichen GitHub-Repositories am 19\. Juni 2025 aktiv auf Codeberg (codeberg.org/uzu/strudel), nachdem Alex McLean das Projekt im Januar 2022 initiiert und Felix Roos es ab Februar 2022 maßgeblich um REPL, Scheduler und Audio-Backend erweitert hatte  
3  
. Die Kernpakete auf npm (@strudel/core, @strudel/draw) liegen mit Stand Dezember 2026 in Version 1.3.0 vor  
11  
.  
Für den produktiven und entwicklerseitigen Einsatz bestehen jedoch klare rechtliche und plattformspezifische Rahmenbedingungen: Das gesamte Strudel-Ökosystem steht unter der **GNU AGPL-3.0**, sodass jede öffentlich bereitgestellte Web-Anwendung, die Strudel einbindet oder modifiziert, ihren vollständigen Quellcode unter derselben Lizenz offenlegen muss  
7  
. Technisch schränken Browser-APIs zudem einzelne Studio-Workflows ein – insbesondere fehlt unter Safari und iOS eine native WebMIDI-Unterstützung, und für komplexes Mehrkanal-Audio verweist die Community bislang auf das alternative SuperDirt-Backend via OSC  
14  
.

## **Kernkonzepte und Code-Grundlagen: Cycles, Patterns und Parallelität**

Strudel bricht mit der linearen Takt-und-Step-Logik klassischer DAWs  
17  
. Die fundamentale Zeiteinheit ist der **Cycle** (Zyklus), der intern als rationaler Bruch repräsentiert wird  
3  
. Während die frühe Architektur-Spezifikation im ICLC-2023-Paper ein Standardtempo von einem Zyklus pro Sekunde (setcps(1)) beschreibt  
3  
, arbeiten aktuelle REPL-Workflows meist mit Zyklen pro Minute über setcpm(): Der Aufruf setcpm(120 / 4\) ergibt 30 Zyklen pro Minute (2 Sekunden pro Zyklus) und entspricht einem 4/4-Takt bei 120 BPM  
4  
.  
Im Browser-REPL auf strudel.cc wird Code live neu ausgewertet, ohne die laufende Audio-Clock anzuhalten  
4  
. Die zentralen REPL-Tastenkürzel und funktionalen Pattern-Konstruktoren fassen die folgende Referenz zusammen  
4  
:

| Kategorie | Kürzel / Funktion | Wirkung im Code bzw. REPL |
| :---- | :---- | :---- |
| **REPL-Evaluation** | Ctrl+Enter / Cmd+Enter | Code auswerten und laufendes Pattern live aktualisieren |
| **REPL-Stopp** | Ctrl+. / Cmd+. | Alle laufenden Patterns stoppen (auf BE-AZERTY: Ctrl+:) |
| **Editor-Kommentar** | Cmd+/ (US-QWERTY) | Zeilen aus-/einkommentieren (Layout-Abhängigkeit bei AZERTY bekannt) |
| **Sequenz** | seq(x, y) | Entspricht Mini-Notation "x y" (alle Elemente innerhalb eines Zyklus) |
| **Alternation** | cat(x, y) | Zyklusweise Verkettung (entspricht Mini-Notation "\<x y\>") |
| **Parallelität** | stack(x, y) | Entspricht Mini-Notation "x,y" (gleichzeitige Layer) |
| **Gewichtete Sequenz** | stepcat(\[3,x\], \[2,y\]) | Entspricht "x@3 y@2" (Aliase: timeCat, timecat) |
| **Polymetrik** | polymeter(\[a,b,c\], \[x,y\]) | Entspricht "{a b c, x y}" (experimentell, Ausrichtung auf kgV der Schritte) |
| **Stille** | silence | Entspricht "\~" (leeres Pattern ohne Ereignisse) |

Für mehrspurige Arrangements auf Top-Level-Ebene empfiehlt Strudel in neueren Releases die **Label-Notation** anstelle tief verschachtelter stack()\-Aufrufe  
23  
. Benannte Labels (wie d1: oder d2:, angelehnt an TidalCycles) lassen sich beliebig wählen, wobei eine wiederholte Nutzung desselben Labels die frühere Definition überschreibt  
23  
. Das anonyme Label \$: darf hingegen beliebig oft auftreten und spielt alle definierten Spuren parallel ab  
23  
. Ein vorangestellter Unterstrich (\_\$:) schaltet einzelne Spuren sofort stumm, während all() eine Transformation global auf alle aktiven Patterns anwendet  
23  
.

```js
setcpm(128 / 4) // 128 BPM im 4/4-Takt (32 Cycles/Min)

// Benannte Labels: erneute Verwendung desselben Labels überschreibt die Vorgängerzeile
d1: s("bd*4").bank("RolandTR909")

// Anonyme Labels ($:): laufen parallel ohne Überschreibung
$: s("hh*16").bank("RolandTR909").gain(".5 .3 .8 .3").hpf(6000)
$: s("~ cp ~ cp").bank("RolandTR909").room(0.15)

// Stummgeschalteter Layer per Unterstrich-Präfix (_$:)
_$: s("rim*4").gain(0.4)

// Globale Transformation über alle aktiven Patterns
all(x => x.compressor(-20))
```

(Code-Muster auf Basis der offiziellen Strudel-Dokumentationen und Release-Notes  
6  
.)  
Für die Syntax-Analyse ist die **String-Semantik** wesentlich: Doppelte Anführungszeichen ("...") aktivieren einzeilige Mini-Notation, Backticks (\`...\`) erlauben mehrzeilige Mini-Notation-Blöcke für übersichtliche Partituren, und einfache Anführungszeichen ('...') markieren reguläre JavaScript-Strings ohne Mini-Notation-Parsing  
4  
. Methodenketten werden von links nach rechts evaluiert (note("c3 e3").s("sawtooth").lpf(800)), wobei nahezu jeder Klang- und Effekt-Parameter selbst wiederum ein Pattern anstelle einer statischen Konstante akzeptiert  
4  
.

## **Mini-Notation als Domain-Specific Language (DSL)**

Um beim Live-Coding komplexe Polyrhythmen mit minimalem Tippaufwand zu formulieren, bettet Strudel die TidalCycles-**Mini-Notation** direkt in JavaScript-Strings ein  
3  
. Intern übersetzt ein mit **Peggy** generierter Parser den String in einen Abstract Syntax Tree (AST), der die korrespondierenden JavaScript-Funktionen (seq, reify, .fast(), .slow() usw.) aufruft  
3  
. Gleichzeitig annotiert der Parser den AST über withMiniLocation und withLocation mit den exakten Quellcode-Positionen, wodurch der CodeMirror-Editor aktive Noten und Samples synchron zur Audiowiedergabe im Quelltext hervorheben kann  
3  
.  
Wie die zentralen Mini-Notation-Operatoren feste Zyklen in exakte rationale TimeSpan\-Intervalle und Hap\-Ereignisse zerlegen – und welchen funktionalen JavaScript-Ausdrücken sie entsprechen –, veranschaulicht der folgende interaktive Zeitleisten-Explorer.  
![][image1]  
Der entscheidende Paradigmenwechsel gegenüber konventionellen Sequencern liegt im Gegensatz zwischen Leerzeichen-Sequenzen und spitzen Klammern  
17  
. Erweitert man note("c e g b") zu note("c d e f g a b"), bleibt die Gesamtdauer eines Zyklus unverändert – jede Note rückt zeitlich enger zusammen und wird kürzer  
17  
. Spitze Klammern (note("\<e5 b4 d5 c5\>")) kehren diese Logik um: Jedes hinzugefügte Element verlängert das Muster automatisch um einen weiteren Zyklus  
17  
. In Verbindung mit einer Multiplikation (note("\<e5 b4 d5 c5 a4 c5\>\*8")) entsteht ein klassisches Step-Sequencer-Verhalten mit konstant 8 Noten pro Zyklus, unabhängig von der Listenlänge  
17  
.  
Die vollständige Operatoren-Grammatik der Mini-Notation deckt neben zeitlichen Unterteilungen auch Polyphonie, Gewichtung, Zufall, euklidische Rhythmen und Polymetrik ab  
17  
:

| Operator | Konzept | Beispiel in Strudel | Semantik / Besonderheit |
| :---- | :---- | :---- | :---- |
| Leerzeichen | Sequenz im Zyklus | sound("bd sd hh cp") | Teilt 1 Zyklus gleichmäßig auf alle Events auf |
| \[ ... \] | Sub-Sequenz (Verschachtelung) | note("e5 \[b4 c5\] d5 \[c5 b4 \[d5 e5\]\]") | Presst die Untersequenz in einen einzelnen Slot der äußeren Ebene |
| \*n | Multiplikation (Beschleunigung) | note("\[e5 b4 d5 c5\]\*2.75") | Ganzzahlige und dezimale Faktoren zulässig |
| /n | Division (Verlangsamung) | note("\[e5 b4 d5 c5\]/2") | Streckt das Pattern über n Zyklen (auch dezimal wie /2.75) |
| \< ... \> | Alternation über Zyklen | note("c \<e g\>") | Pro Zyklus wird genau ein Element weitergeschaltet |
| , | Parallelität / Polyphonie | note("\[g3,b3,e4\]"), s("bd\*4") | Gleichzeitige Wiedergabe (Akkorde oder parallele Drum-Spuren) |
| \~ oder \- | Pause (Stille) | note("b4 \[\~ c5\] d5 \-") | Beide Zeichen erzeugen Stille; Events mit \-, \~ oder \_ als Sound werden übersprungen |
| @n / \_ | Elongation (zeitliches Gewicht) | note("c@3 e") / note("\<\[g3,b3\] \_ a3\>") | @n vergibt relatives Zeitgewicht (Standard: 1); \_ hält das vorherige Event |
| \!n | Replikation | note("c\!3 e") | Wiederholt ein Event n\-mal ohne Tempo-Verdichtung (anders als \*) |
| :x | Sample-Index | sound("hh:0 hh:1 hh:2") | Wählt Null-indiziert eine Variante aus dem Sample-Ordner |
| ? / ?p | Zufälliges Weglassen | note("\[g3,b3,e4\]\*8?0.1") | Standardmäßig 50 % Ausfallwahrscheinlichkeit; ?0.1 entspricht 10 % Ausfall |
| \| | Zufällige Auswahl | note("\[g3\|b3\|e4\] a3") | Wählt pro Event zufällig eine der getrennten Alternativen |
| (k,n,o) | Euklidischer Rhythmus | s("bd(3,8,0)") | Verteilt k Impulse auf n Schritte mit optionalem Offset o (entspricht bd \~ \~ bd \~ \~ bd \~) |
| {a, b} / %n | Polymetrik | note("{d d d a a\# d3 f4}%16") | Richtet ungleich lange Muster schrittweise aus; %n setzt die Schrittzahl pro Zyklus |

(Zusammengestellt aus den offiziellen Mini-Notation-, Factory- und Release-Dokumentationen  
17  
.)  
Bei der funktionalen Variante .euclid(pulses, steps) lässt sich die Struktur zusätzlich über Vorzeichen steuern: Eine negative Impulszahl invertiert den Rhythmus, sodass die Schläge exakt in den Lücken des regulären euklidischen Musters liegen, während eine negative Schrittzahl automatisch zu euclidLegato wechselt  
26  
.

## **Funktionale Pattern-Transformationen, Tonalität und Arrangement**

Weil jedes Pattern eine reine Funktion der Zeit darstellt, beruhen sämtliche Modifikatoren auf **Funktionskomposition** statt auf destruktiver Zustandsänderung: Ein Transformator hüllt das Ursprungspattern in eine neue Funktion ein und verändert entweder den eingehenden Abfrage-Zeitraum (TimeSpan), die ausgegebenen Ereignisse (Hap) oder beides  
3  
.

### **Zeit-, Struktur-, Zufalls- und Signal-Modifikatoren**

Auf zeitlicher Ebene skalieren .fast(n) und .slow(n) die Zyklusgeschwindigkeit, während .fastGap(n) das Pattern zwar beschleunigt, den verbleibenden Teil des Zyklus aber als Stille belässt  
25  
. Für strukturelle Variationen sorgen .rev() (zeitliche Umkehrung), .palindrome() (zyklusweiser Wechsel zwischen vorwärts und rückwärts), .iter(n) (zyklusweise Rotation des Startpunkts einer n\-teiligen Unterteilung) sowie .zoom(begin, end) (Dehnung eines Ausschnitts auf einen vollen Zyklus)  
25  
. Mit .ribbon(offset, cycles) (Kurzform .rib()) wird ein festes Fenster wie aus einem laufenden Tonband herausgeschnitten und geloopt  
26  
. Auf Event- und Stereo-Ebene vervielfacht .ply(n) jeden einzelnen Treffer innerhalb seines Slots, .off(shift, fn) legt eine zeitlich versetzte und transformierte Kopie über das Original, .jux(fn) splittet das Signal links/rechts und wendet fn nur auf den rechten Kanal an (etwa .jux(rev)), und .swingBy() erzeugt Shuffle-Versatz  
25  
.  
Für generative Abwechslung und deterministische Übergänge trennen .struct() und .mask() rhythmische Trigger- und Ausblendmuster von Tonhöhen oder Klangquellen  
23  
. Probabilistische Eingriffe gelingen über .sometimes(), .sometimesBy(prob, fn), .rarely() und .degradeBy(prob), während .when(cond, fn), .lastOf(n, fn) sowie .reset() und .restart() (in einem Breaking Change umbenannt von trig bzw. trigzero) periodische oder bedingte Formverläufe steuern  
18  
. Kontinuierliche LFO-Signale wie sine, saw, cosine, rand und perlin liefern Werte zwischen 0 und 1, lassen sich per .range(min, max) auf Zielparameter (z. B. Filter-Cutoffs) abbilden und bei Bedarf über .segment(n) bzw. .seg(n) in diskrete Events abtasten  
2  
.

### **Pattern-Alignment-Kombinatoren**

Werden zwei Patterns miteinander verrechnet – etwa Noten mit Filter-Werten oder Transpositionen –, entscheidet der Alignment-Modus darüber, welches Pattern die zeitliche Ereignisstruktur vorgibt  
3  
. Standardmäßig übernimmt Strudel (analog zu TidalCycles) die Struktur von links (in)  
3  
. Über explizite Kombinatoren lässt sich dieses Verhalten gezielt umkehren oder verschränken  
3  
: out überträgt Werte von links auf die Ereignisstruktur des rechten Patterns, mix kombiniert beide Strukturen an ihren zeitlichen Schnittmengen zu neuen Events, und squeeze bzw. squeezeout pressen vollständige Zyklen des einen Patterns in die einzelnen Ereignis-Slots des jeweils anderen Patterns  
3  
.

### **Tonalität, Voicings und Song-Arrangement**

Das Modul @strudel/tonal ergänzt Strudel um Skalen- und Akkordlogik  
23  
. Numerische Stufen aus n() werden über .scale("C:minor") auf Tonhöhen abgebildet; Leerzeichen in Skalennamen müssen dabei durch Doppelpunkte ersetzt werden, damit der Parser sie nicht als Sequenz trennt (ohne Oktavangabe gilt Oktave 3 als Standard)  
33  
. Chromatische Verschiebungen erfolgen über .transpose(semitones), skalentreue über .scaleTranspose(steps)  
33  
.  
Akkordsymbole wie C, Am, G7 oder Bb^7 löst chord(...).voicing() über ein Voicing-Wörterbuch auf (Standard seit einem neueren Breaking Change: ireal)  
23  
. Über die Kontrollparameter anchor (Referenzton), mode (below, duck, above, root) und offset lässt sich die Stimmführung präzise im Frequenzbereich ausrichten; mit .rootNotes(octave) lassen sich direkt die Grundtöne der Akkordfolge für Basslinien ableiten  
33  
.  
Für mehrteilige Abläufe reiht arrange(\[cycles, pattern\], ...) definierte Abschnitte über feste Zykluszahlen aneinander  
20  
. Im Live-Betrieb erlauben interaktive Inline-Regler via slider(startwert, min, max, step) direkte Eingriffe ohne erneutes Tippen, und über register('name', fn) lassen sich eigene wiederverwendbare Pattern-Methoden direkt in die Strudel-API einhängen  
23  
.

```js
setcpm(124 / 4)

// Wiederverwendbare Akkordfolge und Pattern-Bausteine
const progression = "<Cm9 Fm9 G7b9 Cm9>"

const drums = stack(
  s("bd(3,8,0), ~ cp ~ cp").bank("RolandTR909"),
  s("hh*16").bank("RolandTR909")
    .gain(perlin.range(0.2, 0.7))
    .degradeBy(slider(0.15, 0, 0.6))
)

const acidBass = note("c2 [c2 eb2] g2 [f2 eb2]")
  .off(1/8, x => x.add(12).degradeBy(0.5))
  .s("sawtooth")
  .lpf(sine.slow(4).range(250, 2200))
  .lpq(10).ftype("ladder")
  .decay(0.2).sustain(0)

const pad = chord(progression)
  .voicing().mode("above:g3")
  .s("supersaw").spread(0.8).detune(0.3).unison(4)
  .lpf(1600).attack(0.3).release(0.8)
  .room(0.5).gain(0.22)

// Long-Form-Arrangement über [Zyklen, Pattern]-Tupel
$: arrange(
  [4, stack(drums, pad)],
  [8, stack(drums, acidBass, pad)],
  [2, stack(acidBass.fast(2), pad.jux(rev))]
)
```

(Code-Konzepte kombiniert aus den offiziellen Referenzen für Mini-Notation, Tonal, Factories und DSP-Features  
2  
.)

## **Klangerzeugung (Superdough) und DSP-Signalkette**

Die standardmäßige Audio-Ausgabe von Strudel übernimmt **superdough** – ein eigenständiger, auch unabhängig von Strudel als npm-Paket nutzbarer Web-Audio-Sampler und \-Synthesizer, der über das dünne Wrapper-Paket @strudel/webaudio angebunden wird  
5  
. Technisch nutzt die Web-Audio-Engine einen *Fire-and-Forget*\-Ansatz, bei dem pro ausgelöstem Event (Hap) ein eigener Audio-Graph erstellt wird; zentrale DSP-Prozesse laufen in **AudioWorklets**, während eine konfigurierbare maxPolyphony\-Grenze bei Überlastung die ältesten laufenden Stimmen freigibt  
3  
.

### **Synthese-Engines, Soundfonts und Sampling-API**

Über den .s()\-Parameter vereint Strudel fünf Klangerzeugungs-Familien unmittelbar in derselben Syntax  
6  
:

| Klangerzeugung | Zentrale Parameter & Syntax | Technische Merkmale |
| :---- | :---- | :---- |
| **Subtraktiv & Noise** | sine, sawtooth, square, triangle, supersaw, white, pink, brown, crackle | Stereo-supersaw mit spread, unison, detune; Puls-Oszillator mit variabler PWM; crackle steuerbar über density 6 |
| **Additiv** | .partials(...), .phases(...) | Direkte Kontrolle über Amplituden und Phasenlagen der Obertöne (z. B. partials(randL(200))) 6 |
| **FM-Synthese** | .fm(), .fmh(), fm1–fm8, fm13 | 8 unabhängige FM-Operatoren mit Modulationsindex (fm), Harmonizitätsverhältnis (fmh) und Matrix-Routing 6 |
| **Wavetable** | wt\_\-Präfix, loopBegin, loopEnd | Über 1.000 Ein-Zyklus-Wellenformen (AKWF-Set) integriert; wt\_\-Samples setzen automatisch loop \= 1 6 |
| **ZZFX & Soundfonts** | ZZFX (20 Parameter), gm\_\-Instrumente (@strudel/soundfonts) | Retro-Size-Coding-Synth von Frank Force sowie General-MIDI-Soundfonts (z. B. gm\_piano, gm\_electric\_piano\_1, gm\_acoustic\_bass) 6 |

Im Bereich Sampling lädt das REPL standardmäßig Drum-Machines aus tidal-drum-machines (wählbar über .bank("RolandTR909") u. a.), Instrumente aus VCSL sowie klassische Dirt-Samples  
25  
. Eigene Audio-Dateien in den Formaten wav, mp3, ogg, flac, aac und m4a lassen sich auf vier Wegen einbinden  
23  
:

1. **Inline-Map oder externe JSON-URL:** Übergabe eines Sample-Objekts mit \_base\-Pfad oder eines Links zu einer strudel.json an samples(...)  
2. 5  
3. .  
4. **GitHub-Kurzschreibweise:** samples('github:tidalcycles/dirt-samples') lädt die strudel.json im Root des angegebenen Repositories (ohne expliziten Repo-/Branch-Namen gelten samples bzw. main als Standard)  
5. 5  
6. .  
7. **Lokale Ordner über** @strudel/sampler**:** Das CLI-Werkzeug npx \--yes @strudel/sampler \--json \> strudel.json erzeugt das Mapping automatisch aus einer lokalen Ordnerstruktur und stellt die Dateien über http\://localhost:5432 bereit (setzt Node.js voraus)  
8. 43  
9. .  
10. **Dynamische Queries und Sprachsynthese (**shabda**):** Über shabda werden Stichwort-Abfragen direkt von freesound.org geladen oder synthetische Sprachsamples in mehreren Sprachen generiert  
11. 43  
12. .

Auf Event-Ebene formen .begin(), .end(), .loop(), .speed(), .slice() und .cut() (Choke-Gruppen nach Vorbild klassischer Drummachines, etwa zum gegenseitigen Abstoppen offener und geschlossener Hi-Hats) jedes Sample individuell  
25  
.

### **Die fixe serielle Effektekette und Orbits**

Eine zentrale Besonderheit von superdough betrifft die **unveränderliche Reihenfolge und Einmaligkeit von Insert-Effekten**  
24  
. Im Gegensatz zu DAW-Plug-in-Racks bestimmt nicht die Schreibreihenfolge im Code, wann ein DSP-Modul greift. Der exakte Signalfluss pro Event – von der Trigger-Prüfung über alle 15 seriellen Insert-Stufen bis zu den parallelen Sends und dem Orbit-Bus – ist im folgenden Architektur-Schema dokumentiert.  
![][image2]  
Aus diesem Signalfluss ergeben sich drei unmittelbare Konsequenzen für den Code: Erstens durchläuft das Signal unabhängig von der Schreibreihenfolge in der Methodenkette **immer zuerst** den Tiefpassfilter lpf (Stufe 3\) und **erst danach** distort (Stufe 10); ein doppelter Aufruf wie .lpf(100).distort(2).lpf(800) kaskadiert keine zwei Filter, sondern überschreibt den ersten Grenzwert mit 800  
24  
. Zweitens erlauben spezialisierte DSP-Erweiterungen wie das analoge Filtermodell .ftype('ladder') (kombiniert mit Filter-Hüllkurve .lpenv() und Resonanz .lpq()) sowie Stereo-Verzerrung (.dist("4:.2")) markante Acid- und Synthesizer-Klangfarben  
23  
. Drittens bündelt jeder **Orbit** den Dry-Pfad gemeinsam mit Delay-Send (delay), Reverb-Send (room) und Ducking (duck): Spuren, die denselben Orbit teilen, nutzen gemeinsame Hall- und Delay-Instanzen  
24  
. Für getrennte Hallräume, gezieltes Sidechain-Ducking oder das Herausführen einzelner Spuren über externe Audio-Router (wie BlackHole 16 in Community-Setups) müssen Patterns explizit auf unterschiedliche Orbits geroutet werden  
24  
.

## **Visuelles Feedback, Hydra-Integration und externe I/O-Protokolle**

Code in Strudel steuert neben Audio-Graphen ebenso Echtzeit-Visualisierungen, WebGL-Video-Synthese und externe Hardware- oder Netzwerk-Schnittstellen  
48  
.

### **Inline-Visualisierungen und Hydra-Kopplung**

Visualisierungen lassen sich entweder **global** als Hintergrund über den gesamten Editor legen (all(pianoroll)) oder per vorangestelltem **Unterstrich (**\_**) inline** direkt unterhalb des jeweiligen Patterns einbetten – darunter .\_pianoroll(), .\_punchcard(), .\_scope(), .\_spectrum() / fscope, .\_pitchwheel() und .\_spiral()  
23  
. Ein wichtiger technischer Unterschied besteht zwischen pianoroll und punchcard: Während .\_pianoroll() den Zustand des Patterns exakt an seiner Position in der Methodenkette rendert, bezieht .\_punchcard() auch nachfolgende Transformationen wie .color("cyan") mit ein und arbeitet ressourcenschonender, weil es dieselbe Datenstruktur wie das Mini-Notation-Highlighting wiederverwendet  
48  
.  
Darüber hinaus ist der Browser-Video-Synthesizer **Hydra** direkt in Strudel ausführbar, sobald am Anfang des Skripts await initHydra() aufgerufen wird  
50  
. Die Funktion H(pattern) übergibt ein Strudel-Pattern zeitlich synchronisiert an Hydra-Shader-Parameter; die Option { detectAudio: true } aktiviert Hydras Echtzeit-FFT-Analyse (() \=\> a.fft\[0\]), und { feedStrudel: 1 } speist den gerenderten Strudel-Canvas inklusive Scopes oder Pianorolls als Texturquelle s0 zur Weiterverarbeitung in Hydra ein  
50  
.

```js
await initHydra({ detectAudio: true, feedStrudel: 1 })

const mel = "<3 4 5 [6 7]*2>"

// Hydra-Shader reagiert auf Strudel-Pattern (H) und Audio-FFT (a.fft)
shape(H(mel)).repeat()
  .scrollY(() => a.fft[0] * 0.25)
  .diff(src(s0).kaleid(H("<4 5 6>")))
  .out(o0)

// Synchronisiertes Strudel-Audio-Pattern mit Inline-Scope
$: n(mel).scale("A:minor").s("piano").room(0.8)._scope()
```

(Kombiniert aus den offiziellen Hydra-Dokumentations- und Bakery-Beispielen  
50  
.)

### **Externe Protokolle (WebMIDI, OSC, MQTT) und Kollaboration in Flok**

Über dedizierte Output-Methoden arbeitet Strudel als algorithmischer Sequencer für Hard- und Software-Synthesizer, SuperCollider oder IoT-Geräte  
3  
:

| Protokoll / Ziel | Zentrale Code-API | Voraussetzungen & technische Grenzen |
| :---- | :---- | :---- |
| **WebMIDI (Out)** | .midi('Port'), .midichan(1), .ccn(74).ccv(0.5), .progNum(), .midicmd('clock') | Keine Zusatzsoftware in Chromium-Browsern; **kein natives WebMIDI in Safari und iOS** 3 |
| **WebMIDI (In)** | const allCC \= await midin('IAC Driver Bus 1') | Empfängt MIDI-CCs für bedingte Pattern-Logik; Keyboard-Eingaben nutzen fixe Notendauern, da Superdough keine unbestimmten Notenlängen unterstützt 32 |
| **OSC / SuperDirt** | .osc() (oder Audio-Target in Einstellungen auf OSC) | Erfordert lokales SuperCollider, sc3-plugins, SuperDirt/StrudelDirt und Node.js-Proxy (pnpm run osc); laut Nutzerberichten stabiler für Mehrkanal-Audio 14 |
| **Csound (WASM)** | @strudel/csound | Führt Csound-Orchester per WebAssembly direkt im Browser aus 3 |
| **MQTT (IoT)** | .mqtt(user, pass, '/topic', 'wss://...', id, 0\) | Sendet Pattern-Ereignisse über WebSocket-MQTT an externe Broker 49 |
| **WebSerial** | WebSerial-Output | Direkte serielle Ansteuerung von Mikrocontrollern (u. a. für vernetzte Robotik-Choreografie genutzt) 3 |

Bei der MIDI-CC-Modulation führt die standardmäßige Links-Ausrichtung (in) häufig zu treppenförmigen Verläufen: In note("c a f e").ccn(74).ccv(sine.slow(4)).midi() wird der LFO nur zu den vier Noten-Startpunkten ausgewertet  
31  
. Für flüssige Controller-Fahrten trennt man Noten und CC-Spur mittels stack() und diskretisiert das kontinuierliche Signal über .segment()  
31  
:

```js
stack(
  note("c3 a2 f2 e2"),
  ccv(sine.segment(16).slow(4)).ccn(74)
).midichan(1).midi('IAC Driver Bus 1')
```

(Entnommen aus der offiziellen MIDI-Dokumentation  
31  
; Hinweis zur Werte-Skalierung: learn/input-output dokumentiert ccv normalisiert auf 0..1, während die API-Kurzreferenz 0-127 nennt  
32  
.)  
Für gemeinsames Live-Coding in Echtzeit bindet **Flok** (flok.cc, Code-Repository unter codeberg.org/munshkr/flok) Strudel nativ als Web-Plugin in kollaborative Mehrbenutzer-Sitzungen mit bis zu 8 parallelen Panels (neben Hydra, Mercury, textmode.js und lokalen REPL-Targets) ein  
56  
. Zwischen den Panels vermitteln drei spezielle Brückenfunktionen: P() wertet Strudel-Mini-Patterns synchron in Hydra aus, useStrudelCanvas(s0) leitet den Strudel-Canvas weiter, und .analyze("flok-master") im Strudel-Panel stellt FFT-Daten (fft()) für audio-reaktive Visuals bereit  
56  
.

## **Interne Architektur, Einbettung in eigene Projekte und Vergleich mit TidalCycles**

Strudel ist als modulares **Monorepo** (verwaltet mit pnpm, gebündelt mit Vite) konzipiert, dessen Einzelschichten separat unter dem npm-Namespace @strudel/\* veröffentlicht werden  
7  
. Die folgende Architektur-Übersicht zeigt den vollständigen Laufzeitpfad vom Editor über Transpilierung, Parser und Scheduler bis zu den modularen Output-Backends.  
![][image3]

### **Laufzeit-Pipeline: Transpiler,** queryArc **und Cyclist-Scheduler**

Da reguläres JavaScript für schnelles Live-Coding syntaktisch deutlich ausführlicher ist als Haskell, transformiert @strudel/transpiler (auf Basis von Babel/escodegen) den Quellcode vor jeder Auswertung auf AST-Ebene – unter anderem für Top-Level-Labels (\$:), implizites Mini-Notation-Parsing und Editor-Highlighting-Positionen  
3  
. Experimentell erlaubt die Kombination aus await initTidal() und dem Tagged-Template-Literal tidal\` d1 \$ s "bd\*4" \` sogar das direkte Schreiben von TidalCycles-Syntax im Strudel-REPL  
23  
.  
Zur Laufzeit treibt der Event-Scheduler (cyclist.mjs bzw. eine clockworker\-basierte Variante mit browserübergreifender Multi-Window-Synchronisation) die Pattern-Abfrage an  
23  
. In periodischen Intervallen ruft der Scheduler pattern.queryArc(begin, end, { \_cps: this.cps }) auf  
3  
. Die zurückgegebenen Hap\-Objekte tragen Nutzwert (hap.value), Beginn (hap.whole.begin) und Dauer (hap.duration) und werden präzise an die Audio-Ausgabe übergeben (superdough(hap.value, deadline, hap.duration / cps, cps))  
3  
.

### **Einbettung in eigene Web-Projekte und Lizenzpflichten**

Für die Integration von Strudel in Web-Apps, Tutorials oder eigene Musik-Interfaces stehen vier abgestufte Pfade bereit  
7  
:

1. **Direktes** \<iframe\>**:** Entweder über einen datenbankgestützten Kurzlink (https\://strudel.cc/?xwWRfuCE8TAR, ohne dauerhafte Verfügbarkeitsgarantie) oder über einen Base64-codierten Hash-Langlink (https\://strudel.cc/\#c2V0Y3BzKDEp...) ohne Server-Abhängigkeit  
2. 7  
3. .  
4. **Web Component mit iframe (**@strudel/embed**):** Stellt \<strudel-repl\> bereit; der Pattern-Code wird in HTML-Kommentare (\<\!-- ... \--\>) gekapselt, damit spitze Klammern (\<\>) nicht als HTML-Tags interpretiert werden  
5. 7  
6. .  
7. **Direkte DOM-Komponente ohne iframe (**@strudel/repl**):** Rendert \<strudel-editor\> unmittelbar im DOM und unterstützt explizites **Version-Pinning** (etwa @strudel/repl@1.0.2), damit künftige Strudel-Updates bestehende Patterns nicht verändern  
8. 7  
9. .  
10. **Headless-Engine / Custom UI (**@strudel/web **oder npm-Pakete):** Für eigene Benutzeroberflächen ohne CodeMirror bietet @strudel/web eine schlanke API (initStrudel(), .play(), hush()), während einzelne @strudel/\*\-Pakete über einen ES-Module-Bundler wie Vite eingebunden und per evalScope() im Ausführungs-Scope registriert werden  
11. 7  
12. .

```html
<!-- Variante A: Direkt eingebetteter Editor mit gepinnter Version -->
<script src="https://unpkg.com/@strudel/repl@1.0.2"></script>
<strudel-editor>
  <!--
    setcps(1)
    n("<0 1 2 3 4>*8").scale('G4:minor')
  -->
</strudel-editor>

<!-- Variante B: Headless-Integration für eigene UIs -->
<script src="https://unpkg.com/@strudel/web@1.0.3"></script>
<button id="play">Play</button>
<button id="stop">Stop</button>
<script>
  initStrudel();
  document.getElementById('play').addEventListener('click', () =>
    note('<c a f e>(3,8)').jux(rev).play()
  );
  document.getElementById('stop').addEventListener('click', () => hush());
</script>
```

(Code-Beispiele aus dem offiziellen Technical Manual  
7  
.)  
Bei jeder öffentlichen Web-Einbettung greift die **GNU AGPL-3.0**: Projekte, die Strudel einbinden, modifizieren oder aus dessen Quellcode abgeleitete Klone erstellen, müssen ihren vollständigen Quellcode unter derselben (oder einer kompatiblen freien) Lizenz bereitstellen, Änderungen mit Datum dokumentieren und dürfen Strudel nicht mit lizenz-inkompatiblen proprietären Bibliotheken kombinieren  
7  
. Für die mitgelieferten Standard-Soundbanks gelten gesonderte Lizenzhinweise im dough-samples\-Repository  
13  
.

### **Strudel vs. TidalCycles und das Entwickler-Ökosystem**

Gegenüber seinem Vorbild TidalCycles – und im weiteren Feld von Live-Coding-Systemen wie Sonic Pi (Ruby) oder FoxDot/Renardo (Python)  
62  
– tauscht Strudel statische Typsicherheit und native Desktop-DSP gegen sofortige Browser-Verfügbarkeit und enge Web-Integration  
2  
:

| Kriterium | Strudel (JavaScript / Web) | TidalCycles (Haskell / Desktop) |
| :---- | :---- | :---- |
| **Setup & Einstieg** | Zero-Install im Browser (strudel.cc); integrierte Audio-Engine (superdough) 1 | Erfordert lokale Installation von Haskell/GHC, SuperCollider und SuperDirt 2 |
| **Typsystem & Syntax** | Dynamisch typisiert; nutzt Babel-Transpiler für kompakte Live-Syntax; erlaubt JS-Arrays direkt in Pattern-Funktionen (note(c3, \[e3, g3\])) 3 | Starkes statisches Typsystem; von Haus aus sehr knappe funktionale Syntax ohne Klammer-Overhead 3 |
| **Audio-Backend & Routing** | Web Audio API \+ AudioWorklets; sehr niedrige Einstiegshürde, aber laut Nutzerberichten eingeschränkt bei nativem Mehrkanal-Audio im Browser 14 | Native SuperCollider/SuperDirt-Engine; laut Community-Erfahrung robuster für Mehrkanal-Setups und hohe DSP-Last (keine unabhängigen Benchmarks in den Quellen) 14 |
| **Visuals & Kollaboration** | Native Inline-Visuals, direktes Hydra-WebGL im selben Tab, P2P-Kollaboration über flok.cc 48 | Externe Visual-Tools typischerweise über OSC gekoppelt; Kollaboration über lokale Bridges (flok-repl, Troop) 56 |
| **Schnittstellen** | WebMIDI (Chromium), OSC-Proxy, WebSerial, MQTT, Web Components (@strudel/\*) 3 | Natives OSC an SuperDirt/DAWs, direkte System-MIDI-Anbindung ohne Browser-Restriktionen |

Rund um das Kernprojekt hat sich bis 2026 ein eigenständiges Entwickler-Ökosystem jenseits des Browsers gebildet: Eine auf Tauri/Rust basierende Desktop-Hülle (strudel-desktop auf Codeberg, AGPL-3.0) ermöglicht Offline-Betrieb und lokalen Dateisystem-Zugriff  
65  
; hinzu kommen offlinefähige VS-Code-Erweiterungen (strudelvs für Strudel 1.2.x+ mit Live-Highlighting)  
45  
, Neovim-Anbindungen (strudel.nvim, strudel-server)  
66  
, ein Obsidian-Plugin  
68  
sowie spezialisierte WebRTC-Bridges wie @mapaudio/mapuzu zur Steuerung externer Instrumente wie PAM  
66  
. Während im KI-Umfeld mehrere externe MCP-Server entstanden sind, die Sprachmodellen über @strudel/core und @strudel/mini Zugriff auf Pattern-Generierung geben  
70  
, positioniert sich das Strudel-Kernprojekt selbst mit einer expliziten *Post-AI humane policy for live coding development* (POLICY.md) auf Codeberg klar zugunsten menschlicher Urheberschaft in der Live-Coding-Entwicklung  
73  
.

#### **Referenzen**

1. The History of Live Coding: From Bell Labs to the Algorave \- Soniare, [https\://www\.soniare.net/blog/history-of-livecoding](https://www.soniare.net/blog/history-of-livecoding)  
2. Getting Started Strudel \- GitHub Pages, [https\://urswilke.github.io/strudel/learn/getting-started/](https://urswilke.github.io/strudel/learn/getting-started/)  
3. [https\://zenodo.org/records/7842142/files/mclean\_roos\_strudel.pdf?download=1](https://zenodo.org/records/7842142/files/mclean_roos_strudel.pdf?download=1)  
4. Strudel (Grade A) \- Claude Skill \- Skills Directory, [https\://www\.skillsdirectory.com/skills/ahgraber-strudel](https://www.skillsdirectory.com/skills/ahgraber-strudel)  
5. superdough \- NPM, [https\://www\.npmjs.com/package/superdough](https://www.npmjs.com/package/superdough)  
6. Synths Strudel, [https\://strudel.cc/learn/synths/](https://strudel.cc/learn/synths/)  
7. [https\://strudel.cc/technical-manual/project-start/](https://strudel.cc/technical-manual/project-start/)  
8. Architecture Overview \- r0astr, [https\://r0astr.org/developers/architecture/](https://r0astr.org/developers/architecture/)  
9. GitHub \- tidalcycles/strudel: MOVED TO CODEBERG, [https\://github.com/tidalcycles/strudel](https://github.com/tidalcycles/strudel)  
10. tidalcycles/strudel \| DeepWiki, [https\://deepwiki.com/tidalcycles/strudel](https://deepwiki.com/tidalcycles/strudel)  
11. @strudel/core \- npm, [https\://www\.npmjs.com/package/@strudel/core?activeTab=dependencies](https://www.npmjs.com/package/@strudel/core?activeTab=dependencies)  
12. @strudel/draw \| Yarn, [https\://classic.yarnpkg.com/en/package/@strudel/draw](https://classic.yarnpkg.com/en/package/@strudel/draw)  
13. strudel \- GitHub, [https\://github.com/neubig/strudel](https://github.com/neubig/strudel)  
14. Anyone having experience with multichannel audio from strudel, [https\://www\.reddit.com/r/strudel/comments/1r3spzy/anyone\_having\_experience\_with\_multichannel\_audio/](https://www.reddit.com/r/strudel/comments/1r3spzy/anyone_having_experience_with_multichannel_audio/)  
15. Best Free Browser-Based Music Production Tools That Need No Install, [https\://browserpedia.com/best/browser-music-production-tools](https://browserpedia.com/best/browser-music-production-tools)  
16. \[Megathread\] Neue Softsynths, Software und Apps : r/synthesizers, [https\://www\.reddit.com/r/synthesizers/comments/1tjvnu4/megathread\_new\_softsynths\_software\_and\_apps/?tl=de](https://www.reddit.com/r/synthesizers/comments/1tjvnu4/megathread_new_softsynths_software_and_apps/?tl=de)  
17. Mini Notation Strudel, [https\://strudel.cc/learn/mini-notation/](https://strudel.cc/learn/mini-notation/)  
18. GitHub \- vakofmaya/BreathOfStrudle: A Complete A \-to- Final Track, [https\://github.com/vakofmaya/BreathOfStrudle](https://github.com/vakofmaya/BreathOfStrudle)  
19. strudel-neon-lab/CLAUDE.md at main · catherinezetadrones-stack, [https\://github.com/catherinezetadrones-stack/strudel-neon-lab/blob/main/CLAUDE.md](https://github.com/catherinezetadrones-stack/strudel-neon-lab/blob/main/CLAUDE.md)  
20. Creating Patterns \- strudel DOCS, [https\://strudel.cc/learn/factories/](https://strudel.cc/learn/factories/)  
21. Strudel editor shortcuts for international keyboards \#901 \- GitHub, [https\://github.com/tidalcycles/strudel/issues/901](https://github.com/tidalcycles/strudel/issues/901)  
22. strudel-box \- Visual Studio Marketplace, [https\://marketplace.visualstudio.com/items?itemName=deep2universe.strudel-box](https://marketplace.visualstudio.com/items?itemName=deep2universe.strudel-box)  
23. Strudel Blog \- dough, [https\://strudel.cc/blog/](https://strudel.cc/blog/)  
24. Audio effects Strudel, [https\://strudel.cc/learn/effects/](https://strudel.cc/learn/effects/)  
25. Workshop Recap \- strudel DOCS, [https\://strudel.cc/workshop/recap/](https://strudel.cc/workshop/recap/)  
26. Time Modifiers Strudel, [https\://strudel.cc/learn/time-modifiers/](https://strudel.cc/learn/time-modifiers/)  
27. Decomposer: Learning to Decompile Symbolic Music to Programs, [https\://arxiv.org/pdf/2607.01849](https://arxiv.org/pdf/2607.01849)  
28. robertnetwork/strudel-small · Data Studio · Datasets at Hugging Face, [https\://huggingface.co/datasets/robertnetwork/strudel-small/viewer](https://huggingface.co/datasets/robertnetwork/strudel-small/viewer)  
29. Alternating over an odd number of cycles, then repeating : r/strudel, [https\://www\.reddit.com/r/strudel/comments/1qy2b5o/alternating\_over\_an\_odd\_number\_of\_cycles\_then/](https://www.reddit.com/r/strudel/comments/1qy2b5o/alternating_over_an_odd_number_of_cycles_then/)  
30. Decomposer: Learning to Decompile Symbolic Music to Programs, [https\://arxiv.org/html/2607.01849v1](https://arxiv.org/html/2607.01849v1)  
31. MIDI & OSC Strudel \- GitHub Pages, [https\://urswilke.github.io/strudel/learn/input-output/](https://urswilke.github.io/strudel/learn/input-output/)  
32. Reference Strudel \- dough, [https\://strudel.cc/reference/](https://strudel.cc/reference/)  
33. Tonal Functions Strudel, [https\://strudel.cc/learn/tonal/](https://strudel.cc/learn/tonal/)  
34. How to make a song that ends? : r/strudel \- Reddit, [https\://www\.reddit.com/r/strudel/comments/1q98ue1/how\_to\_make\_a\_song\_that\_ends/](https://www.reddit.com/r/strudel/comments/1q98ue1/how_to_make_a_song_that_ends/)  
35. strudel-scripts/prebake.strudel at main · switchangel/strudel-scripts, [https\://github.com/switchangel/strudel-scripts/blob/main/prebake.strudel](https://github.com/switchangel/strudel-scripts/blob/main/prebake.strudel)  
36. strudel-ts/strudel-types.d.ts at main · mnvr/strudel-ts \- GitHub, [https\://github.com/mnvr/strudel-ts/blob/main/strudel-types.d.ts](https://github.com/mnvr/strudel-ts/blob/main/strudel-types.d.ts)  
37. strudel music programming language, [https\://orgwiki.space/areas/random/20230823175841-strudel\_music\_programming\_language.html](https://orgwiki.space/areas/random/20230823175841-strudel_music_programming_language.html)  
38. Long form composition in Strudel \#629 \- GitHub, [https\://github.com/tidalcycles/strudel/discussions/629](https://github.com/tidalcycles/strudel/discussions/629)  
39. strudel: "@quincy not quite slash chords…" \- TOPLAP Social, [https\://social.toplap.org/@strudel/113430060160054428](https://social.toplap.org/@strudel/113430060160054428)  
40. @strudel/webaudio \| Yarn, [https\://classic.yarnpkg.com/en/package/@strudel/webaudio](https://classic.yarnpkg.com/en/package/@strudel/webaudio)  
41. strudel-llm-mirror/packages/superdough/superdough.mjs at main, [https\://github.com/calvinw/strudel-llm-mirror/blob/main/packages/superdough/superdough.mjs](https://github.com/calvinw/strudel-llm-mirror/blob/main/packages/superdough/superdough.mjs)  
42. Strudel Blog, [https\://strudel.patternclub.org/blog/](https://strudel.patternclub.org/blog/)  
43. Samples Strudel, [https\://strudel.cc/learn/samples/](https://strudel.cc/learn/samples/)  
44. Strudel Cheatsheet \| PDF \- Scribd, [https\://de.scribd.com/document/659073261/strudel-cheatsheet](https://de.scribd.com/document/659073261/strudel-cheatsheet)  
45. Strudel VS \- Visual Studio Marketplace, [https\://marketplace.visualstudio.com/items?itemName=cmillsdev.strudelvs](https://marketplace.visualstudio.com/items?itemName=cmillsdev.strudelvs)  
46. 7\. daslang strudel vs strudel.cc — Feature Comparison, [https\://docs.edenspark.io/index/daslang/reference/strudel\_vs\_strudel\_cc.html](https://docs.edenspark.io/index/daslang/reference/strudel_vs_strudel_cc.html)  
47. Tutorial/help to get strudel out to a DAW? \- Reddit, [https\://www\.reddit.com/r/strudel/comments/1paq6eg/tutorialhelp\_to\_get\_strudel\_out\_to\_a\_daw/](https://www.reddit.com/r/strudel/comments/1paq6eg/tutorialhelp_to_get_strudel_out_to_a_daw/)  
48. Visual Feedback Strudel, [https\://strudel.cc/learn/visual-feedback/](https://strudel.cc/learn/visual-feedback/)  
49. MIDI, OSC & MQTT Strudel, [https\://strudel.cc/learn/input-output/](https://strudel.cc/learn/input-output/)  
50. Hydra Strudel, [https\://strudel.cc/learn/hydra/](https://strudel.cc/learn/hydra/)  
51. Low-frequency oscillators (LFO) Strudel, [https\://strudel.cc/learn/lfo/](https://strudel.cc/learn/lfo/)  
52. Strudel Community Bakery, [https\://strudel.cc/bakery/](https://strudel.cc/bakery/)  
53. rustel/docs/hydra.md at main \- GitHub, [https\://github.com/tzfm/rustel/blob/main/docs/hydra.md](https://github.com/tzfm/rustel/blob/main/docs/hydra.md)  
54. Getting Started Strudel, [https\://strudel.cc/workshop/getting-started/](https://strudel.cc/workshop/getting-started/)  
55. Strudel: Live Coding Patterns on the Web, [https\://algorithmicpattern.org/2023/05/15/strudel-live-coding-patterns-on-the-web/](https://algorithmicpattern.org/2023/05/15/strudel-live-coding-patterns-on-the-web/)  
56. Flok, [https\://munshkr.github.io/flok/](https://munshkr.github.io/flok/)  
57. flok.cc \- textmode.js, [https\://code.textmode.art/docs/live-coding-flok-cc](https://code.textmode.art/docs/live-coding-flok-cc)  
58. GitHub \- munshkr/flok: Web-based P2P collaborative editor for live, [https\://github.com/munshkr/flok](https://github.com/munshkr/flok)  
59. strudel-llm-mirror/packages/core/cyclist.mjs at main \- calvinw \- GitHub, [https\://github.com/calvinw/strudel-llm-mirror/blob/main/packages/core/cyclist.mjs](https://github.com/calvinw/strudel-llm-mirror/blob/main/packages/core/cyclist.mjs)  
60. strudel-conduct \| Skills Marketplace · LobeHub, [https\://lobehub.com/de/skills/vanities-toaster-strudel-strudel-conduct](https://lobehub.com/de/skills/vanities-toaster-strudel-strudel-conduct)  
61. @strudel/hydra CDN by jsDelivr \- A CDN for npm and GitHub, [https\://www\.jsdelivr.com/package/npm/@strudel/hydra](https://www.jsdelivr.com/package/npm/@strudel/hydra)  
62. starting live coding, what language / system should I pick? \- Reddit, [https\://www\.reddit.com/r/livecoding/comments/1gqbb87/starting\_live\_coding\_what\_language\_system\_should/](https://www.reddit.com/r/livecoding/comments/1gqbb87/starting_live_coding_what_language_system_should/)  
63. Tidal Cycles – Live coding music with Algorithmic patterns, [https\://news.ycombinator.com/item?id=36967413](https://news.ycombinator.com/item?id=36967413)  
64. any good software suggestions? : r/livecoding \- Reddit, [https\://www\.reddit.com/r/livecoding/comments/wilvqk/any\_good\_software\_suggestions/](https://www.reddit.com/r/livecoding/comments/wilvqk/any_good_software_suggestions/)  
65. Strudel Desktop: Bringing Live Coding Music to Desktop Platforms, [https\://www\.naderlabs.io/blog/strudel-desktop-live-coding-music](https://www.naderlabs.io/blog/strudel-desktop-live-coding-music)  
66. Open source package for live coding PAM via Strudel & TidalCycles, [https\://www\.reddit.com/r/livecoding/comments/1y0dijf/open\_source\_package\_for\_live\_coding\_pam\_via/](https://www.reddit.com/r/livecoding/comments/1y0dijf/open_source_package_for_live_coding_pam_via/)  
67. Community & Resources \- Bulka.app, [https\://bulka.app/en/learn/community/](https://bulka.app/en/learn/community/)  
68. Strudel REPL \- Obsidian Plugin, [https\://community.obsidian.md/plugins/strudel-repl](https://community.obsidian.md/plugins/strudel-repl)  
69. @mapaudio/mapuzu \| npm.io, [https\://npm.io/package/@mapaudio/mapuzu](https://npm.io/package/@mapaudio/mapuzu)  
70. strudel-ai-dj/PLAN.md at main \- GitHub, [https\://github.com/TheSmallPixel/strudel-ai-dj/blob/main/PLAN.md](https://github.com/TheSmallPixel/strudel-ai-dj/blob/main/PLAN.md)  
71. strudel-mcp \- server-node \- Glama, [https\://glama.ai/mcp/servers/utenadev/strudel-mcp/tree](https://glama.ai/mcp/servers/utenadev/strudel-mcp/tree)  
72. Releases · williamzujkowski/live-coding-music-mcp \- GitHub, [https\://github.com/williamzujkowski/strudel-mcp-server/releases](https://github.com/williamzujkowski/strudel-mcp-server/releases)  
73. Strudel's post-ai humane policy on software development \- Reddit, [https\://www\.reddit.com/r/strudel/comments/1xexepq/strudels\_postai\_humane\_policy\_on\_software/](https://www.reddit.com/r/strudel/comments/1xexepq/strudels_postai_humane_policy_on_software/)

[image1]: img/mini-notation-timeline.png
[image2]: img/superdough-signalkette.png
[image3]: img/architektur-pipeline.png