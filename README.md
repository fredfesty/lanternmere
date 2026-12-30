# Lanternmere

**Raise the land. Light the dark.** A 3D god game that runs in the browser.

### ▶ [Play it](https://fredfesty.github.io/lanternmere/)

![A lamphouse at dusk](docs/cover.jpg)

The sea has swallowed most of the world, and the lamps have gone out. You are the Keeper, a small light over the water. Your people, the **Wicken**, will build wherever you make the ground level. The **Hollow** gods would prefer the dark, and they can shape land too.

It is an original game with its own world, peoples, powers and music, made out of love for the god games of the late Amiga years.

| | |
|---|---|
| ![A village by day](docs/village.jpg) | ![A winter night](docs/night.jpg) |
| ![Kilnheart, the volcano](docs/volcano.jpg) | ![Karn Dool the Loud](docs/intro.jpg) |

## How it works

- **Shape the land.** Level ground becomes farmland. More of it turns a camp into a hall, a lamphouse and at last a Great Lantern.
- **Gather Glow.** Your people send you light. Moonwells give more to whoever lives beside them.
- **Work fourteen wonders.** Bloom, Sleeper's Shrug (an earthquake), Wisp Fen (a bog that lures walkers), Kilnheart (a volcano), the Wickwarden, Thunderhead, Briar, Kitewind, Lamp Moths, Falling Star, Colossus, The Maw, High Tide, and The Long Walk, which ends everything.
- **Sing.** The Hearth song settles your people, the Road song gathers them at a banner, the War song sends them hunting.
- **Forty worlds** in eight reaches, each under a different god, from gentle to merciless. **Wild waters** makes endless islands from any number.

## Controls

| | |
|---|---|
| Left button | raise land, hold and drag to level |
| Right button | lower land |
| W A S D, middle drag, minimap | move |
| Q E, wheel | turn, zoom |
| 1 to 0, R F G T | choose a wonder, then click |
| Z X C | Hearth, Road and War songs |
| Space, Tab | pause, change speed |
| V, M, Esc | 1989 picture, sound, menu |

On a touch screen: tap or drag with the chosen tool, two fingers move, turn and zoom.

## Inside

One self-contained `index.html`, no libraries and no downloaded assets. The engine is the one written for [Karapax](https://github.com/fredfesty/karapax), extended with living terrain, water, a full day and night, and hundreds of lamps.

- `src/sim` the rules, the rival's mind and the worlds. No graphics, so bots can play thousands of games.
- `src/gfx` a deferred WebGL2 renderer: shadows, volumetric mist, water with reflections, up to 256 lights, temporal anti-aliasing.
- `src/view` turns the state of a world into pictures. `src/ui` the interface. `src/audio` a software synth that renders every sound and all eight pieces of music at start-up.
- `tools/models` every model, written as code and sculpted by `tools/bake.mjs`.

```
node tools/bake.mjs         sculpt the models (only what changed)
node tools/volume.mjs       check that every volume button goes the right way
node tools/build.mjs        build index.html
node tools/play.mjs 1 40 4 steady    let bots play the worlds
node tools/flow.mjs out     walk through the game in a headless browser
```
