# IBSU — The Ink Gallery

**Live: https://ibsu-ink-gallery.netlify.app**

An interactive mini-game landing page for [IBSU](https://ibsu.edu.ge/en/entrant/) admissions.
You walk an ink stickman down a hand-drawn gallery hall and push open one of six
doors; each one pops a sketched-paper modal and opens the matching section of the
IBSU entrant site in a new tab.

Built with **Three.js r169**, **GSAP 3** and the **Web Audio API**. No build step,
no bundler, no image or audio assets — every texture is drawn onto a `<canvas>` at
load time and every sound is synthesised.

```
index.html    markup, CDN imports, all UI overlays
styles.css    the ink/paper UI layer — logo, HUD, modals, touch controls
game.js       the game: world, character, physics, audio, interaction
```

---

## Running it

`game.js` is an ES module, so the page must be served over HTTP — opening
`index.html` straight off the filesystem will fail on the module import.

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

Any static host works: GitHub Pages, Netlify, Vercel, S3, or dropping the three
files into an existing site.

`netlify.toml` is already configured — no build command, publish from the repo
root, and an explicit `text/javascript` content type for `game.js` (an ES module
served with the wrong MIME type is refused by the browser). Connect the repo in
Netlify and pushes deploy themselves.

> The current live deploy is the single-file `dist/index.html`, uploaded
> directly rather than built from the repo. Connecting the Git repo will switch
> it to the multi-file version and make deploys automatic.

### Dependencies (all from CDN, already wired up in `index.html`)

| Library | Version | Purpose |
| --- | --- | --- |
| [Three.js](https://cdn.jsdelivr.net/npm/three@0.169.0/build/three.module.js) | 0.169.0 | WebGL scene, loaded via an `importmap` |
| [GSAP](https://cdn.jsdelivr.net/npm/gsap@3.12.5/dist/gsap.min.js) | 3.12.5 | door swings, modal transitions, preloader fade |
| [Caveat](https://fonts.google.com/specimen/Caveat) + [Kalam](https://fonts.google.com/specimen/Kalam) | — | the handwriting, via Google Fonts |

If the fonts are slow or blocked the preloader gives up after 4 seconds and falls
back to a generic cursive stack — the page never hangs on them.

---

## The door URLs

| Door | Goes to |
| --- | --- |
| Programs | `ibsu.edu.ge/en/entrant/catalog-of-programs/` |
| Tuition | `ibsu.edu.ge/en/entrant/tuition-fees/` |
| Fees | `ibsu.edu.ge/en/entrant/tuition-fees/` — IBSU publishes both on one page |
| Calculation | `ibsu.edu.ge/entrant/calculation/` |
| Trainings For Pupils | `ibsu.edu.ge/en/entrant/seasonal-schools/` |
| Open Day | the Google Form registration link |

Two notes on those last two. **Calculation** has no `/en/` in its path — that is
the URL as supplied; if an English version exists, swap it in. The **Open Day**
form link was cleaned before use: `/u/0/` and `authuser=0` pin a Google link to
account slot 0, which sends anyone signed into a second Google account to the
wrong place or an error, and `edit_requested`, `pli` and the `fbclid` tracker
were artifacts of how the link was shared.

`DOOR_DEFS` at the top of `game.js` is the only place URLs appear:

```js
const DOOR_DEFS = [
  { name: 'Programs', side: 'L', z: -6, url: 'https://…', blurb: '…' },
  …
];
```

Editing that array is also how you rename a door, move it to the other wall
(`side: 'L' | 'R'`), slide it along the hall (`z`, running 0 → -42), or change
the copy in its popup. The room, the walls, the signs, the collision volumes,
the click targets and the guide's door menu are all generated from it.

---

## The guide

First-time visitors get a **How to move** card as soon as the hall appears —
a drawn keyboard diagram (the arrow cross, WASD, Space, E) rather than a
paragraph of prose, plus the six doors listed as clickable chips that walk the
stickman straight there. It remembers itself in `localStorage`, so it only
interrupts once; the **?** button reopens it any time.

On a touch device the same card swaps the key caps for the on-screen controls
that actually exist — joystick, **JUMP**, **OPEN** — since a phone has no Space
bar to press.

The guide is properly modal: input doesn't reach the game behind it, and the
render loop stops while it's up. That second part matters — a live WebGL canvas
under a full-screen `backdrop-filter: blur()` forces the compositor to re-blur
every frame, and it's shown to every first-time visitor at the exact moment the
page is busiest.

## Controls

| | Desktop | Mobile |
| --- | --- | --- |
| Walk | `W A S D` / arrow keys | virtual joystick, bottom-left |
| Walk to a point | click the floor | tap the floor |
| Walk to a door and open it | click the door | tap the door |
| Jump | `Space` | **JUMP** button |
| Open a nearby door | `E` / `Enter` | **OPEN** button |
| Close a popup | `Esc` | ✕ or "Keep exploring" |

---

## How it works

**Style.** Every surface is an unlit `MeshBasicMaterial`, so nothing is shaded —
depth comes from flat tonal steps (two ceiling greys, a lighter wall, a white
floor) and from solid black geometry. Bold "strokes" are filled black quads with a
white quad floated a few millimetres in front, which is what gives the picture
frames and door trim their weight. Thin pen lines use a shared `LineBasicMaterial`
with a small vertex-jitter patched into its shader on a stepped clock, so the ink
"boils" ~8 times a second the way redrawn animation does.

**Textures.** The door signage, eighteen artworks and the wall text are all
drawn to `<canvas>` at boot with a wobbling-line helper, then uploaded as
`CanvasTexture`. That is why the handwriting fonts have to resolve before the
world is built, and why the preloader has real work to report.

**Door signage.** Each door is labelled twice, so it reads as a navigation item
from anywhere in the hall: a large plaque on the wall above the frame, and the
name lettered onto the leaf itself with a little "this way" arrow, for when
you're stood close and the plaque is out of shot. Long names wrap and shrink to
fit automatically — "Trainings For Pupils" sets to three lines on the leaf and
one on the plaque without any per-door tuning. The leaf's back face carries a
copy spun 180°, because a `DoubleSide` plane viewed from behind would otherwise
show the word mirrored once the door swings open.

**Movement.** Physics runs on a fixed 60 Hz sub-step, not on the frame delta —
clamping the delta instead makes a slow device run the game in slow motion, so
the character covers less ground per second on a cheap phone than on a desktop.
Sub-stepping holds his speed constant down to ~8 fps, with a step budget so a
long stall can't be caught up in one lurch through a wall. On top of that:
acceleration + friction + gravity, with a collision pass that
clamps to the room shell, pushes out of the rope stanchions, and treats any door
leaf swung into the room as a capsule segment. Input is deliberately
**world-relative, not camera-relative**: the camera follows the stickman's facing
and the stickman turns to face wherever he's going, so deriving the input basis
from the camera closes a feedback loop and he spirals. The camera's yaw is instead
limited to ±45° around the hall axis, which keeps the shot pointing down the
gallery and keeps "forward" meaning the same thing on screen all game.

**Audio.** Synthesised on demand — the jump is a triangle sweep plus a noise
transient, deliberately routed at `gain = 1.0` (full volume) per the brief; the
creak is a sawtooth with an accelerating pitch-warble LFO through a sweeping
bandpass, finished with a latch clack. The context is created on the first user
gesture, as browsers require.

**The new tab.** When the popup appears it waits 850 ms — long enough for the
modal to land on screen — then calls `window.open`. That is still inside the
browser's transient-activation window from the keypress or click that opened the
door, so pop-up blockers stay happy. If a browser refuses anyway, the modal says
so and the **Go to the page** button (a real `<a target="_blank">`, so it always
works) takes over.

---

## Public API

`window.IBSUGallery` is exposed for anything outside the game — a nav menu that
should walk the stickman to a door, an analytics hook, or a test:

```js
IBSUGallery.goToDoor('Tuition');   // walk there and open it (name or index)
IBSUGallery.placeAt(0, -20);       // teleport, skipping the walk
IBSUGallery.doors;                 // [{ name, url, visited, x, z }, …]
IBSUGallery.state;                 // { x, y, z, grounded, busy, visited, near }
IBSUGallery.jump();
IBSUGallery.interact();
IBSUGallery.setMuted(true);
```

---

## Notes

- Responsive down to 320 px. On narrow screens the vertical FOV widens to hold
  the *horizontal* field of view roughly constant, so a portrait phone sees the
  same width of hall instead of cropping it away.
- Device pixel ratio is capped at 2 (1.6 on touch) — there is a lot of geometry
  in the hall and a 3× buffer buys nothing on a phone.
- `prefers-reduced-motion` is respected for the UI animations.
- The game pauses when the tab is hidden and resumes cleanly, including after the
  auto-opened tab steals focus.

---

## `dist/index.html`

A generated single-file build: Three.js and GSAP bundled in with esbuild, both
fonts inlined as base64, no external requests at all. It exists because some
hosts can only be handed one self-contained file, and because a strict CSP
blocks CDN scripts.

It is a build artifact, not the source. Edit `game.js`, then regenerate:

```bash
npx esbuild game.js --bundle --format=iife --minify --target=es2020 --outfile=bundle.js
```

…and inline `bundle.js`, `styles.css`, the fonts and the markup from
`index.html` into one document. The hand-maintained multi-file version at the
repo root is what normal hosting should serve.
