# Third-party notices

SpotyAmp's own code (everything in this repository) is under the [MIT License](LICENSE).
This repository contains **no third-party code, fonts, images or skins**.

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
