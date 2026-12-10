# Third-party notices

SpotyAmp's own code (everything in this repository) is under the [MIT License](LICENSE).
The only third-party code in this repository is in `extension/spotyamp-milkdrop.js`, for the MILKDROP
visualizer (below). There are no third-party fonts, images or skins.

## Included: the MILKDROP visualizer (`extension/spotyamp-milkdrop.js`)

| Package | License | What it is |
|---|---|---|
| [butterchurn](https://github.com/jberg/butterchurn) 2.6.7, `lib/butterchurn.min.js` | MIT, © 2013-2018 Jordan Berg | A WebGL implementation of the MilkDrop visualizer. Included unmodified. |
| [butterchurn-presets](https://github.com/jberg/butterchurn-presets) 2.4.7, `lib/butterchurnPresets.min.js` | MIT, © 2013-2018 Jordan Berg | 98 MilkDrop presets converted for butterchurn. Included unmodified. |

The full MIT License text of both packages is at the top of `extension/spotyamp-milkdrop.js`.

MilkDrop was created by Ryan Geiss. Each preset was written by the people named in its name. The presets
included are:

- $$$ Royal - Mashup (197)
- $$$ Royal - Mashup (220)
- $$$ Royal - Mashup (431)
- _Aderrasi - Wanderer in Curved Space - mash0000 - faclempt kibitzing meshuggana schmaltz (Geiss color mix)
- _Geiss - Artifact 01
- _Geiss - Desert Rose 2
- _Geiss - untitled
- _Rovastar + Geiss - Hurricane Nightmare (Posterize Mix)
- Aderrasi + Geiss - Airhandler (Kali Mix) - Canvas Mix
- Aderrasi - Potion of Spirits
- Aderrasi - Songflower (Moss Posy)
- Aderrasi - Storm of the Eye (Thunder) - mash0000 - quasi pseudo meta concentrics
- An AdamFX n Martin Infusion 2 flexi - Why The Sky Looks Diffrent Today - AdamFx n Martin Infusion - Tack Tile Disfunction B
- cope + martin - mother-of-pearl
- Cope - The Neverending Explosion of Red Liquid Fire
- Eo.S. + Phat - cubetrace - v2
- Eo.S. + Zylot - skylight (Stained Glass Majesty mix)
- Eo.S. - glowsticks v2 05 and proton lights (+Krash′s beat code) _Phat_remix02b
- fiShbRaiN + Flexi - witchcraft 2.0
- flexi + amandio c - organic [random mashup]
- flexi + amandio c - organic12-3d-2.milk
- Flexi + amandio c - piercing 05 - Kopie (2) - Kopie
- flexi + fishbrain - neon mindblob grafitti
- flexi + geiss - pogo cubes vs. tokamak vs. game of life [stahls jelly 4.5 finish]
- Flexi + Martin - astral projection
- Flexi + Martin - cascading decay swing
- Flexi + stahlregen - jelly showoff parade
- Flexi - alien fish pond
- Flexi - area 51
- flexi - bouncing balls [double mindblob neon mix]
- Flexi - infused with the spiral
- Flexi - mindblob [shiny mix]
- Flexi - mindblob mix
- flexi - mom, why the sky looks different today
- flexi - patternton, district of media, capitol of the united abstractions of fractopia
- Flexi - predator-prey-spirals
- Flexi - smashing fractals [acid etching mix]
- flexi - swing out on the spiral
- Flexi - truly soft piece of software - this is generic texturing (Jelly) 
- flexi - what is the matrix
- Flexi, fishbrain, Geiss + Martin - tokamak witchery
- Flexi, martin + geiss - dedicated to the sherwin maxawow
- Fumbling_Foo & Flexi, Martin, Orb, Unchained - Star Nova v7b
- Geiss + Flexi + Martin - disconnected
- Geiss - Cauldron - painterly 2 (saturation remix)
- Geiss - Reaction Diffusion 2
- Geiss - Spiral Artifact
- Geiss - Thumb Drum
- Geiss, Flexi + Stahlregen - Thumbdrum Tokamak [crossfiring aftermath jelly mashup]
- Goody - The Wild Vort
- high-altitude basket unraveling - singh grooves nitrogen argon nz+
- Idiot - Star Of Annon
- Krash + Illusion - Spiral Movement
- martin + flexi - diamond cutter [prismaticvortex.com] - camille - i wish i wish i wish i was constrained
- Martin - acid wiring
- martin - angel flight
- martin - another kind of groove
- martin - bombyx mori
- martin - castle in the air
- martin - chain breaker
- Martin - charisma
- martin - disco mix 4
- martin - extreme heat
- martin - frosty caves 2
- martin - fruit machine
- martin - ghost city
- martin - glass corridor
- martin - infinity (2010 update)
- Martin - liquid arrows
- martin - mandelbox explorer - high speed demo version
- martin - mucus cervix
- Martin - QBikal - Surface Turbulence IIb
- martin - reflections on black tiles
- martin - stormy sea (2010 update)
- martin - The Bridge of Khazad-Dum
- martin - witchcraft reloaded
- martin [shadow harlequins shape code] - fata morgana
- martin, flexi, fishbrain + sto - enterstate [random mashup]
- Milk Artist At our Best - FED - SlowFast Ft AdamFX n Martin - HD CosmoFX
- ORB - Waaa
- Phat+fiShbRaiN+Eo.S_Mandala_Chasers_remix
- Rovastar + Loadus + Geiss - FractalDrop (Triple Mix)
- Rovastar - Oozing Resistance
- sawtooth grin roam
- shifter - dark tides bdrv mix 2
- suksma - heretical crosscut playpen
- suksma - Rovastar - Sunflower Passion (Enlightment Mix)_Phat_edit + flexi und martin shaders - circumflex in character classes in regular expression
- suksma - uninitialized variabowl (hydroponic chronic)
- suksma - vector exp 1 - couldn′t not
- TonyMilkdrop - Leonardo Da Vinci's Balloon [Flexi - merry-go-round + techstyle]
- TonyMilkdrop - Magellan's Nebula [Flexi - you enter first + multiverse]
- Unchained & Rovastar - Wormhole Pillars (Hall of Shadows mix)
- Unchained - Rewop
- Unchained - Unified Drag 2
- yin - 191 - Temporal singularities
- Zylot - Paint Spill (Music Reactive Paint Mix)
- Zylot - Star Ornament
- Zylot - True Visionary (Final Mix)


## Software SpotyAmp runs with (not included)

| Software | License | How SpotyAmp uses it |
|---|---|---|
| [Spicetify CLI](https://github.com/spicetify/cli) | LGPL-2.1 | Installed separately by the user. It patches the Spotify desktop app so extensions can run, and loads `extension/spotyamp.js`. SpotyAmp calls the `Spicetify.*` objects it provides at runtime; no Spicetify code is copied or redistributed here. |
| Spotify desktop app | Proprietary, © Spotify AB | SpotyAmp runs inside the user's own copy and uses its player, library, search, equalizer, lyrics and audio-analysis features. Use of Spotify is subject to [Spotify's Terms of Use](https://www.spotify.com/legal/end-user-agreement/). Modifying the client with Spicetify is the user's own choice. |
| macOS `osacompile`, `codesign` | Part of macOS | Used by `macos/build-switch-app.sh` to build the optional SpotyAmp Switch app on the user's machine. |
| Swift, Core Audio, Accelerate, Network (Apple) | Part of macOS / Command Line Tools | Used by `macos/audio-helper/` to build the optional SpotyAmp Audio helper on the user's machine. Nothing of them is copied here. |

## Fonts

SpotyAmp uses fonts already installed on the system (Tahoma, Verdana, Arial, Courier New, Menlo), named
in CSS. No font files are included or redistributed.

## Trademarks

"Spotify" is a trademark of Spotify AB. "Winamp" is a trademark of its owner. Other names may be trademarks
of their respective owners. They are used here only to describe compatibility and inspiration. SpotyAmp
is not affiliated with, endorsed by or sponsored by any of them.
