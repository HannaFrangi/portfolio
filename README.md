# Hanna Al Frangi — portfolio

Personal site of Hanna Al Frangi, a React & React Native developer in Lebanon who also teaches kids robotics at RoboStars.

Live: https://portfolio-seven-puce-lxb2vtku9r.vercel.app (moving to a custom domain soon)

## The planet (`/`)

The portfolio is a small planet you walk around on. You're the robot; the road goes past a building for every project, and you walk in through the front door, down the hall and out the back. Inside are the project's real screens and what I did on it. There's no score and nothing to unlock.

- **RoboStars** is a robotics workshop with a gate that checks who you are, **TheBooker** a salon, **SMS Cleaning** a dirty floor that comes up clean wherever you walk, **HomeRoots** a living room and **Reevu** a restaurant. The observatory on the hill is the "About me", the rocket is the contact page, and one plot is still free.
- Walk with the arrow keys or `WASD` (`Shift` runs, `Space` jumps, twice for a flip). On a computer the mouse is the camera, like in a game: click to go to what you're looking at, `1`–`8` for the places, `E` for the orange button, `Esc` to get the mouse back. On a phone, drag to walk, tap a spot to go there, or tap the robot to jump. The list of places walks you to any door by itself, and **Skip the walk** goes straight in.
- **Just show me the site** is on screen the whole time and opens the regular page at `/site`. Browsers without WebGL are sent there by themselves, and old links such as `/#work` still land on the right section.
- **Run into things:** there are balls to kick about, and one kicked at a sprint goes all the way round the planet and hits you in the back (jump and it passes underneath). Walk into another robot and it steps aside; sprint into one and it goes flying, sees stars, gets up and waves. Trees drop their leaves, lamps flicker, bushes rustle, fences can be jumped, and a rock at full speed puts you on your back. Benches, logs and rocks can be jumped onto, and the big mushrooms by the road throw you higher every time you land on them.
- **Look up:** clouds, birds, hot-air balloons and an airship by day, other planets beyond them, and northern lights and falling stars at night.

## The regular page (`/site`)

A light, retro-futurist "space-age studio": sage and cream, soft 3D clay shapes, frosted cards, and one burnt-orange accent.

- **Hero:** a cut-out portrait standing on a tiny planet that has a building for every project, with availability and a link to the work.
- **Featured project (RoboStars):** a pinned section where a tablet scrolls the real site as you scroll.
- **Selected works:** a sideways rail of client projects (a grid on tablets, a stack on phones). Each device screen shows a full-page capture of the live site and scrolls from top to bottom while its card is on screen.
- **About, Toolkit, and a "Currently" card.**
- **Build a RoboStars bot:** drag the logo pieces back together (or press "Build it for me").
- **Night shift:** a dark theme that re-lights the same studio instead of inverting it. It follows the system setting until you pick one.
- A few easter eggs. Open DevTools for a hint.

## Stack

- [Next.js 16](https://nextjs.org) (App Router, statically rendered) and React 19
- [React Three Fiber](https://r3f.docs.pmnd.rs) + [drei](https://drei.docs.pmnd.rs) + three.js for the 3D
- Tailwind CSS 4
- [Lenis](https://lenis.darkroom.engineering) for smooth scrolling
- Vercel for hosting and analytics

## How it's built

### The planet

- **The walking knows nothing about graphics.** `lib/planet/` is plain functions over plain data: the lie of the land, what's in the way, how to get from door to door, and what every stop says. The tests walk every route in milliseconds.
- **The physics are home-made** (`lib/planet/balls.ts`, `lib/planet/bump.ts`): plain functions like the walking, so there's no engine to download and the tests can kick a ball round the planet without a browser. Walking to a place from the list never gets you knocked over: the robot goes round things by itself and hops over fences.
- **The rooms are modelled in Blender** (`blender/rooms.py`) with only their light baked, so painted edges stay sharp up close. The same script writes `lib/planet/rooms.json`, which tells the walking code where the furniture, screens, windows and stops are.
- **The planet keeps your time** (`lib/planet/sun.ts`). The sun stands where your device's clock says it should: morning in the morning, stars and lit windows at two at night. It goes along with you, so it's the same time at every door.
- **It's the same hour inside as outside** (`components/planet/engine/indoors.ts`). Blender bakes each room's light twice, once for what comes in from outside and once for the lamps, and the browser mixes the two by how high the sun is: daylight, sunset, or moonlight with the lamps on. It also adds your robot's shadow in the sun, the beams with dust in them, a floor that reflects the room, and the view outside. Phones work out the shine on the floor instead of drawing the room twice.
- **The scene is three.js without React** (`components/planet/engine/`): `outdoors.ts` is the planet, `hall.ts` a room, and `stage.ts` switches between them and loads a room while you're still walking up to it. The materials ask how high the sun is over them, so day, dusk and night each have their place on the globe.
- **The words are ordinary HTML** (`Hud.tsx`) from `lib/content.ts`, so they work with a keyboard and a screen reader. Sounds are synthesised in `sound.ts`; there are no audio files.

### The regular page

- **One WebGL canvas for the whole page.** `components/three/Stage.tsx` mounts a single fixed, transparent canvas; every 3D spot on the page is a drei `View` that paints into it, so the site only ever uses one GL context.
- **Scroll drives everything.** `components/ScrollDriver.tsx` writes each section's progress into a CSS variable and slides the Works rail sideways while its section is pinned. Sections only pin when a whole frame fits: at least 1024×600, without reduced motion. That rule lives in two places that must match, `lib/pin.ts` and the `pin:` variant in `globals.css`.
- **Adaptive quality.** The canvas lowers its resolution when frames drop and switches to smaller screen textures on slow devices (`lib/quality.ts`).
- **Accessible by default.** Reduced motion turns off smooth scrolling, pinning and 3D movement and shows every section in its finished state. There's a skip link, a theme-aware focus ring, screen-reader text for the animated name, and a keyboard route through the build-a-bot game.
- **3D never blocks the page.** three.js and the scenes load after the text, and each project's captures download only when its section is a screen away.
- **Works without WebGL.** If the 3D can't start, `components/StageMount.tsx` marks the page `data-gl="none"`: the portrait and the project screens fall back to flat images, and the build-a-bot game is hidden.

## Project layout

```
app/
  page.tsx          the planet, plus the same facts as text for crawlers and screen readers
  site/page.tsx     the regular page, section by section
  not-found.tsx     the 404 page
  layout.tsx        fonts, metadata, theme boot script
  globals.css       design tokens (light + Night shift) and component styles
  llms.txt/         plain-text summary for AI assistants
  robots.ts, sitemap.ts
components/
  planet/           the walkable planet: scene engine, controls, words, sound
  three/            Stage (shared canvas), scenes, and 3D pieces (planet, landmarks, robot, devices)
  RobotBuilder.tsx  build-a-bot game
  EasterEggs.tsx    console greeting and the after-midnight extras
  ...
lib/
  content.ts        all the copy: projects, experience, toolkit, "Currently"
  planet/           the land, the places, the rooms and how to walk in them
  json-ld.ts        structured data, shared by both pages
  site.ts           the public URL used in metadata
public/textures/    site captures shown on the device screens (+ -sm versions for slow devices)
public/models/      the planet, robot and devices, built from blender/ (+ -sm textures for slow devices)
blender/            Python that models, lights and bakes them
```

Most text changes only need `lib/content.ts`. Both pages, `llms.txt` and the structured data all read from it.

## Running it

```bash
npm install
npm run dev     # http://localhost:3000
npm run lint
npm run build
```

### The 3D models

The planet, its buildings, the robot and the devices are modelled by Python in `blender/`, with their light baked into textures (one set for day, one for Night shift). To change them, edit `blender/landmarks.py` (or `blender/rooms.py` for the insides) and run this with [Blender](https://www.blender.org) installed:

```bash
npm run models                                                        # full quality
blender -b --factory-startup -P blender/build.py -- preview world     # just renders, into blender/out
blender -b --factory-startup -P blender/build.py -- rooms room=sms    # one room, then node blender/pack.mjs room-sms
blender -b --factory-startup -P blender/build.py -- sky preview       # clouds, balloons, airship and birds
blender -b --factory-startup -P blender/build.py -- garden preview    # trees, bushes, benches, lamps and stones
```

In development, **Shift+M** toggles the midnight easter egg so it can be checked at any hour. It is stripped from production builds.

### Tests

End-to-end tests (Playwright, in `e2e/`) run against the production build on a desktop and a phone viewport:

```bash
npm run build
npx playwright install chromium   # once
npm run test:e2e                  # or PW_CHANNEL=chrome npm run test:e2e to use your installed Chrome
```

For the planet they walk every route between the doors and down every hall, check that nobody gets through a wall, that a ball comes back round and that the hour is the visitor's own, then go through it in a browser by keyboard and by touch, and check that it ends with a way to write to Hanna and hands over to `/site` without WebGL. For the regular page they check that it loads without errors and starts the 3D, survives without WebGL, never scrolls sideways, fits tablets and small laptops, and that the current-section marker, the 404 page, Night shift, build-a-bot, Copy email, the midnight badge, reduced motion, the SEO endpoints, the JSON-LD and the security headers all work.

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck, build and these tests on every pull request and on every push to `production`.

### Environment

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SITE_URL` | The public origin for canonical URLs, the sitemap, `llms.txt` and JSON-LD. Set it once a custom domain is live; until then Vercel's production URL is used. |

## SEO and AI search

Both pages are server-rendered and open to all crawlers. The site ships a sitemap, `robots.txt`, `llms.txt`, Open Graph images, and a linked `Person` / `ProfilePage` / `CreativeWork` JSON-LD graph built from `lib/content.ts`.

## Workflow

- `development` is the default branch; every push gets a Vercel preview.
- `production` is the live site. Changes reach it through a pull request from `development`.
- Dependabot opens grouped dependency updates weekly (`.github/dependabot.yml`). Vercel skips preview builds for those branches (`vercel.json`).
- Security headers, including a baseline Content-Security-Policy, are set in `next.config.ts`.

## Notes

- The downloadable CV is `public/HannaAlFrangi-CV.pdf`. Source résumé files in `app/*.pdf` are gitignored on purpose.
- Fonts are self-hosted (Instrument Serif and Syne in `app/fonts`); Geist comes from `next/font`.
